package com.hanseongge.domain.order.service;

import com.hanseongge.domain.cart.entity.Cart;
import com.hanseongge.domain.cart.entity.CartItem;
import com.hanseongge.domain.cart.repository.CartItemRepository;
import com.hanseongge.domain.cart.repository.CartRepository;
import com.hanseongge.domain.order.dto.OrderCreateRequest;
import com.hanseongge.domain.order.dto.OrderStatusGroup;
import com.hanseongge.domain.order.dto.OrderResponse;
import com.hanseongge.domain.order.entity.Order;
import com.hanseongge.domain.order.entity.OrderItem;
import com.hanseongge.domain.order.entity.OrderItemComponent;
import com.hanseongge.domain.order.entity.OrderStatus;
import com.hanseongge.domain.order.entity.PaymentMethod;
import com.hanseongge.domain.order.repository.OrderItemComponentRepository;
import com.hanseongge.domain.order.repository.OrderItemRepository;
import com.hanseongge.domain.order.repository.OrderRepository;
import com.hanseongge.domain.policy.service.RefundPolicyService;
import com.hanseongge.domain.pricing.service.PriceCalculationService;
import com.hanseongge.domain.pricing.service.PriceQuote;
import com.hanseongge.domain.product.entity.Product;
import com.hanseongge.domain.product.entity.ProductOption;
import com.hanseongge.domain.product.repository.ProductOptionRepository;
import com.hanseongge.domain.product.repository.ProductRepository;
import com.hanseongge.domain.setting.service.SystemSettingService;
import com.hanseongge.global.error.BusinessException;
import com.hanseongge.global.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * 주문 (STEP 13).
 *
 * <h2>이 클래스가 지키는 것</h2>
 * <ol>
 *   <li><b>금액은 여기서만 정해진다.</b> 화면이 보낸 금액을 받는 경로가 없다 (원칙 P1)</li>
 *   <li><b>주문 시점에 다시 계산한다.</b> 장바구니에 담을 때 값이 아니라, 주문서를 만드는
 *       그 순간의 시세로 계산해 스냅샷으로 박는다</li>
 *   <li><b>재고를 주문서 생성에서 가져간다.</b> 결제 승인에서 빼면 마지막 하나를 두 사람이
 *       모두 결제하는 일이 생긴다</li>
 * </ol>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderService {

    private static final DateTimeFormatter ORDER_NO_DATE = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final String ORDER_NO_PREFIX = "HS";

    /** 주문번호 충돌 시 재시도 횟수. 같은 날 같은 순번을 두 요청이 동시에 집을 때를 위한 것이다. */
    private static final int ORDER_NO_RETRY = 5;

    /** 비회원 한 번호가 결제하지 않고 걸어 둘 수 있는 주문 수. */
    private static final int GUEST_MAX_PENDING_ORDERS = 3;

    private final OrderRepository orderRepository;
    private final OrderItemRepository orderItemRepository;
    private final OrderItemComponentRepository componentRepository;
    private final CartRepository cartRepository;
    private final CartItemRepository cartItemRepository;
    private final ProductRepository productRepository;
    private final ProductOptionRepository optionRepository;
    private final PriceCalculationService priceCalculationService;
    private final RefundPolicyService refundPolicyService;
    private final SystemSettingService settingService;

    // =================================================================
    // 생성
    // =================================================================

    /**
     * 장바구니를 주문서로 만든다.
     *
     * <p>담긴 줄 중 <b>하나라도</b> 주문할 수 없으면 주문서를 만들지 않는다. 문제가 있는 줄만
     * 빼고 진행하면, 고객은 자기가 고른 것이 다 들어간 줄 알고 결제한다 — 결제가 끝난 뒤에야
     * 빠진 것을 안다.
     */
    @Transactional
    public OrderResponse createFromCart(Long userId, OrderCreateRequest request) {
        requireCurrentRefundPolicy(request);

        List<Priced> priced;
        if (request.directItem() != null) {
            // 바로 구매 — 장바구니를 읽지 않는다. 장바구니에 무엇이 담겨 있든 이 주문과
            // 무관하다. 상세에서 「바로 구매」를 몇 번 오가도 주문은 늘 이 한 품목이다.
            OrderCreateRequest.DirectItem direct = request.directItem();
            lockOptions(direct.optionId() == null ? List.of() : List.of(direct.optionId()));
            priced = List.of(price(direct.productId(), direct.optionId(), direct.quantity()));
        } else {
            List<CartItem> cartItems = cartItemsOf(userId);
            if (cartItems.isEmpty()) {
                throw new BusinessException(ErrorCode.ORDER_NOTHING_TO_ORDER);
            }
            lockOptions(cartItems.stream().map(CartItem::getOptionId).toList());
            priced = new ArrayList<>(cartItems.size());
            for (CartItem cartItem : cartItems) {
                priced.add(price(cartItem));
            }
        }
        return place(userId, null, request, priced);
    }

    /**
     * 비회원 주문서를 만든다.
     *
     * <p>회원 주문과 <b>같은 값매김·재고·결제수단 판정</b>을 지난다 ({@link #place}). 다른 것은
     * 품목이 어디서 오느냐뿐이다 — 회원은 서버의 장바구니, 비회원은 요청에 실린 목록
     * (브라우저 쿠키의 장바구니 또는 바로 구매의 한 품목)이다. 어느 쪽이든 받는 것은
     * 상품·옵션·수량뿐이고 금액은 여기서 매긴다.
     *
     * @param orderer 주문자. 번호는 문자 인증을 통과한 토큰의 것이어야 한다
     */
    @Transactional
    public OrderResponse createForGuest(GuestOrderer orderer, OrderCreateRequest request,
                                        List<OrderCreateRequest.DirectItem> requested) {
        requireCurrentRefundPolicy(request);

        // 결제하지 않은 주문도 재고를 쥐고 있다 (무통장은 입금 기한까지). 인증받은 번호 하나로
        // 주문을 끝없이 걸어 두면 가게의 재고가 통째로 묶인다. 회원은 가입에 본인인증이
        // 들지만 비회원은 문자 한 통이라, 여기서 수를 묶는다.
        long pending = orderRepository.countByUserIdIsNullAndOrdererPhoneAndStatusIn(
                orderer.phone(), List.of(OrderStatus.ORDER_CREATED, OrderStatus.PAYMENT_PENDING));
        if (pending >= GUEST_MAX_PENDING_ORDERS) {
            throw new BusinessException(ErrorCode.GUEST_TOO_MANY_PENDING_ORDERS);
        }

        // 같은 규격이 두 줄로 오면 한 줄로 합친다. 따로 두면 줄마다 "재고가 남았다"고 보고
        // 합쳐서는 모자란 주문이 재고 차감에서야 걸린다.
        Map<String, OrderCreateRequest.DirectItem> merged = new java.util.LinkedHashMap<>();
        for (OrderCreateRequest.DirectItem item : requested) {
            merged.merge(item.productId() + ":" + item.optionId(), item,
                    (a, b) -> new OrderCreateRequest.DirectItem(
                            a.productId(), a.optionId(), a.quantity() + b.quantity()));
        }
        if (merged.isEmpty()) {
            throw new BusinessException(ErrorCode.ORDER_NOTHING_TO_ORDER);
        }

        lockOptions(merged.values().stream().map(OrderCreateRequest.DirectItem::optionId).toList());
        List<Priced> priced = new ArrayList<>(merged.size());
        for (OrderCreateRequest.DirectItem item : merged.values()) {
            // 장바구니는 담을 때 감춘 상품을 거르지만 이 목록은 화면이 보낸 것이다.
            // 번호를 하나씩 넣어 숨긴 상품을 주문으로 확인하는 길을 막는다.
            Product product = item.productId() == null ? null
                    : productRepository.findById(item.productId()).orElse(null);
            if (product == null || !product.isVisible()) {
                throw new BusinessException(ErrorCode.ORDER_ITEM_UNAVAILABLE);
            }
            priced.add(price(item.productId(), item.optionId(), item.quantity()));
        }
        return place(null, orderer, request, priced);
    }

    /** 동의한 환불규정이 지금 판인가. */
    private void requireCurrentRefundPolicy(OrderCreateRequest request) {
        // 동의한 판이 지금 판인가. 읽는 사이 규정이 개정됐으면 새 규정으로 다시 동의받는다 —
        // "개정 전 내용에 동의한 주문"을 개정 후에 만들면 어느 쪽 규정도 댈 수 없게 된다.
        long currentPolicyId = refundPolicyService.currentId();
        if (!request.refundPolicyId().equals(currentPolicyId)) {
            throw new BusinessException(ErrorCode.REFUND_POLICY_CHANGED,
                    "개정 전 환불규정으로 주문 시도: agreed=" + request.refundPolicyId()
                            + " current=" + currentPolicyId);
        }
    }

    /**
     * 값매김이 끝난 품목으로 주문서를 만든다. 회원 주문과 비회원 주문이 함께 지난다.
     *
     * @param userId  회원 주문이면 회원 id, 비회원이면 null
     * @param orderer 비회원 주문이면 주문자, 회원이면 null
     */
    private OrderResponse place(Long userId, GuestOrderer orderer, OrderCreateRequest request,
                                List<Priced> priced) {
        BigDecimal itemsTotal = BigDecimal.ZERO;
        for (Priced line : priced) {
            itemsTotal = itemsTotal.add(line.quote().totalFor(line.quantity()).value());
        }

        PaymentMethod paymentMethod = resolvePaymentMethod(request, priced);
        String depositorName = null;
        OffsetDateTime depositDueAt = null;
        if (paymentMethod.isBankTransfer()) {
            depositorName = requireDepositorName(request);
            requireBankAccountConfigured();
            depositDueAt = OffsetDateTime.now().plusHours(depositDueHours());
        }

        BigDecimal shippingFee = shippingFeeFor(itemsTotal);
        Order order = saveWithOrderNo(userId, orderer, itemsTotal, shippingFee, request,
                paymentMethod, depositorName, depositDueAt);

        List<OrderItem> items = new ArrayList<>(priced.size());
        for (Priced line : priced) {
            // 재고는 여기서 가져간다. 모자라면 트랜잭션이 통째로 돌아가 주문도 남지 않는다.
            line.option().decreaseStock(line.quantity());

            OrderItem item = orderItemRepository.save(
                    OrderItem.snapshot(order.getId(), line.product(), line.option(),
                            line.quote(), line.quantity()));
            items.add(item);

            // 금액이 어떻게 나왔는지를 함께 남긴다 (V8 D-2). 나중에 다시 계산할 수 없다.
            componentRepository.saveAll(line.quote().components().stream()
                    .map(component -> OrderItemComponent.snapshot(item.getId(), component))
                    .toList());
        }

        // ⚠️ 여기서 장바구니를 비우지 않는다.
        //
        // 주문서는 아직 결제되지 않은 상태다. 여기서 비우면 결제창에서 그만둔 고객이
        // <b>돌아왔을 때 빈 장바구니를 본다</b> — 무엇을 담았는지 다시 찾아야 하고,
        // 그 지점에서 대부분 떠난다. 비우는 일은 결제가 승인된 뒤에 한다
        // ({@code PaymentService.settle}).

        log.info("[ORDER] 주문서 생성 orderNo={} {} amount={} lines={}",
                order.getOrderNo(),
                orderer == null ? "userId=" + userId : OrderOwner.guest(orderer.phone()).describe(),
                order.getTotalAmount(), items.size());
        return OrderResponse.of(order, items);
    }

    /**
     * 결제가 끝난 주문에 들어간 줄만 장바구니에서 지운다.
     *
     * <p>통째로 비우지 않는 이유 — 주문서를 만든 뒤 결제하기까지 사이에 다른 상품을
     * 담았을 수 있다. 그것까지 지우면 산 적도 없는 물건이 사라진다.
     */
    @Transactional
    public void clearOrdered(Long userId, List<OrderItem> items) {
        if (userId == null) {
            // 비회원 주문이다. 장바구니는 손님의 브라우저(쿠키)에 있고, 화면이 비운다.
            return;
        }
        Cart cart = cartRepository.findByUserId(userId).orElse(null);
        if (cart == null || items.isEmpty()) {
            return;
        }
        for (OrderItem item : items) {
            cartItemRepository
                    .findByCartIdAndProductIdAndOptionId(cart.getId(), item.getProductId(), item.getOptionId())
                    .ifPresent(cartItemRepository::delete);
        }
    }

    /** 장바구니 한 줄을 주문 가능 여부까지 확인하며 값매김한다. */
    private Priced price(CartItem cartItem) {
        return price(cartItem.getProductId(), cartItem.getOptionId(), cartItem.getQuantity());
    }

    /** 한 품목을 주문 가능 여부까지 확인하며 값매김한다. 장바구니 줄과 바로 구매가 함께 쓴다. */
    private Priced price(Long productId, Long optionId, int quantity) {
        Product product = productId == null ? null
                : productRepository.findById(productId).orElse(null);
        ProductOption option = product == null || optionId == null ? null
                : optionRepository.findById(optionId).orElse(null);
        if (product == null || option == null) {
            throw new BusinessException(ErrorCode.ORDER_ITEM_UNAVAILABLE);
        }
        // 관리자가 내린 옵션은 팔지 않는다. 장바구니는 담을 때 거르지만 바로 구매는
        // 옵션 id 를 그대로 받으므로, 주문을 만드는 이 자리에서 다시 본다.
        if (!option.isActive()) {
            throw new BusinessException(ErrorCode.ORDER_ITEM_UNAVAILABLE);
        }
        // 상품별 구매 상한 — 바로 구매는 장바구니의 검사를 지나지 않는다.
        if (product.getMaxQty() != null && quantity > product.getMaxQty()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT,
                    "이 상품은 최대 " + product.getMaxQty() + "개까지 주문할 수 있습니다.");
        }

        PriceQuote quote = priceCalculationService.quote(product.getId(), option.getId());
        if (!quote.status().isOrderable() || quote.finalUnitPrice() == null) {
            // 시세문의 상태의 상품은 금액을 정할 수 없다. 0 원으로 내보내면 안 된다.
            throw new BusinessException(ErrorCode.ORDER_ITEM_UNAVAILABLE);
        }
        if (option.getStock() < quantity) {
            throw new BusinessException(ErrorCode.OUT_OF_STOCK);
        }
        return new Priced(product, option, quote, quantity);
    }

    private record Priced(Product product, ProductOption option, PriceQuote quote, int quantity) {
    }

    /**
     * 재고를 볼 옵션들을 먼저 잠근다. 이 뒤에 읽는 재고는 트랜잭션이 끝날 때까지 남이 못 바꾼다.
     *
     * <p>잠그지 않으면 마지막 하나를 두 주문이 동시에 읽고 둘 다 "남았다"고 본다.
     * 순서는 저장소가 id 순으로 맞춘다 ({@code findForUpdateByIdIn}).
     */
    private void lockOptions(List<Long> optionIds) {
        List<Long> ids = optionIds.stream().filter(java.util.Objects::nonNull).distinct().toList();
        if (!ids.isEmpty()) {
            optionRepository.findForUpdateByIdIn(ids);
        }
    }

    // =================================================================
    // 결제수단
    // =================================================================

    /**
     * 이 주문을 어느 수단으로 받을지 정한다. <b>화면이 보낸 값을 그대로 쓰지 않는다.</b>
     *
     * <p>장바구니에 카드로 팔 수 없는 상품이 하나라도 있으면 주문 <b>전체</b>가 무통장이다.
     * 가장 엄격한 줄을 따른다 — 섞인 장바구니에서 카드를 허용하려면 주문을 둘로 쪼개야
     * 하는데, 그러면 배송비·재고·취소가 전부 두 벌이 된다. 쪼개는 일은 고객이 장바구니에서
     * 한다.
     *
     * <p>무통장 전용 주문에 {@code EASY_PAY} 가 오면 조용히 무통장으로 바꾸지 않고
     * <b>거절한다.</b> 고객은 카드로 내려고 버튼을 눌렀고, 말없이 다른 길로 보내면
     * 주문완료 화면에서야 입금하라는 말을 처음 본다.
     *
     * @throws BusinessException 카드로 팔 수 없는 상품이 섞였는데 카드를 고른 경우
     */
    private PaymentMethod resolvePaymentMethod(OrderCreateRequest request, List<Priced> priced) {
        // 카드로 팔 수 없는 상품이 섞였나. 판정은 상품이 스스로 한다 (Product#isCardPayable).
        boolean cardPayable = priced.stream().allMatch(line -> line.product().isCardPayable());

        // 비어 있으면 카드로 본다 — 이 칸이 생기기 전의 화면이 아직 떠 있을 수 있다.
        PaymentMethod requested = request.paymentMethod() == null
                ? PaymentMethod.EASY_PAY
                : request.paymentMethod();

        if (requested == PaymentMethod.EASY_PAY && !cardPayable) {
            throw new BusinessException(ErrorCode.ORDER_CARD_NOT_ALLOWED);
        }
        // 무통장은 언제나 된다. 카드 가능한 상품도 계좌로 받을 수 있다.
        return requested;
    }

    private String requireDepositorName(OrderCreateRequest request) {
        String name = request.depositorName() == null ? "" : request.depositorName().trim();
        if (name.isEmpty()) {
            throw new BusinessException(ErrorCode.ORDER_DEPOSITOR_NAME_REQUIRED);
        }
        return name;
    }

    /**
     * 입금받을 계좌가 설정돼 있는지 본다.
     *
     * <p>없으면 주문을 받지 않는다. 받아 두면 고객은 입금할 곳 없는 주문완료 화면을
     * 보게 되고, 그 주문은 영원히 입금되지 않은 채 재고만 잡고 있는다.
     */
    private void requireBankAccountConfigured() {
        if (bankAccount().isEmpty()) {
            log.error("[ORDER] 무통장 주문을 받을 수 없다 — 입금 계좌가 설정되지 않았다"
                    + " (관리자 설정 BANK_ACCOUNT_BANK/NUMBER/HOLDER)");
            throw new BusinessException(ErrorCode.BANK_ACCOUNT_NOT_CONFIGURED);
        }
    }

    /**
     * 입금받을 계좌. 셋 중 하나라도 비어 있으면 <b>없는 것으로 본다.</b>
     *
     * <p>은행명만 있고 계좌번호가 없는 안내는 안내가 아니다.
     */
    public Optional<BankAccount> bankAccount() {
        String bank = settingService.get("BANK_ACCOUNT_BANK", "").trim();
        String number = settingService.get("BANK_ACCOUNT_NUMBER", "").trim();
        String holder = settingService.get("BANK_ACCOUNT_HOLDER", "").trim();
        if (bank.isEmpty() || number.isEmpty() || holder.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(new BankAccount(bank, number, holder));
    }

    /** 입금 안내 기한(시간). 안내용이며 지나도 자동으로 취소하지 않는다. */
    public int depositDueHours() {
        return settingService.getInt("DEPOSIT_DUE_HOURS", 3);
    }

    /** 입금받을 계좌 — 은행·번호·예금주가 모두 있을 때만 만들어진다. */
    public record BankAccount(String bank, String number, String holder) {
    }

    // =================================================================
    // 조회
    // =================================================================

    /**
     * 내 주문 목록 — 상태 묶음과 기간으로 거른다.
     *
     * <p>거르기를 서버가 한다. 화면이 한 장만 받아 거르면 탭에 적힌 개수(서버 총계)와
     * 목록이 어긋난다 — "결제 대기 3" 을 눌렀는데 비어 있는 식이다.
     *
     * @param group 상태 묶음. null 이면 전체
     * @param from  이 시각부터 (null 이면 처음부터)
     * @param to    이 시각까지 (null 이면 지금까지)
     */
    @Transactional(readOnly = true)
    public Page<OrderResponse> listMine(Long userId, OrderStatusGroup group,
                                        OffsetDateTime from, OffsetDateTime to, Pageable pageable) {
        Page<Order> orders = orderRepository.searchMine(userId,
                group == null ? List.of() : group.statuses(), from, to, pageable);
        if (orders.isEmpty()) {
            return orders.map(order -> OrderResponse.of(order, List.of()));
        }

        // 주문마다 항목을 따로 조회하면 목록 한 장에 쿼리가 스무 번 나간다.
        List<OrderItem> items = orderItemRepository
                .findByOrderIdInOrderByIdAsc(orders.getContent().stream().map(Order::getId).toList());
        Map<Long, List<OrderItem>> byOrder = items.stream()
                .collect(Collectors.groupingBy(OrderItem::getOrderId));
        Map<Long, String> thumbnails = thumbnailsOf(items);

        return orders.map(order -> OrderResponse.of(order,
                byOrder.getOrDefault(order.getId(), List.of()), thumbnails));
    }

    /** 비회원 주문조회 — 인증한 번호로 한 비회원 주문. */
    @Transactional(readOnly = true)
    public Page<OrderResponse> listGuest(OrderOwner owner, Pageable pageable) {
        Page<Order> orders = orderRepository
                .findByUserIdIsNullAndOrdererPhoneOrderByOrderedAtDescIdDesc(owner.guestPhone(), pageable);
        if (orders.isEmpty()) {
            return orders.map(order -> OrderResponse.of(order, List.of()));
        }
        List<OrderItem> items = orderItemRepository
                .findByOrderIdInOrderByIdAsc(orders.getContent().stream().map(Order::getId).toList());
        Map<Long, List<OrderItem>> byOrder = items.stream()
                .collect(Collectors.groupingBy(OrderItem::getOrderId));
        Map<Long, String> thumbnails = thumbnailsOf(items);

        return orders.map(order -> OrderResponse.of(order,
                byOrder.getOrDefault(order.getId(), List.of()), thumbnails));
    }

    @Transactional(readOnly = true)
    public OrderResponse getMine(Long userId, String orderNo) {
        return getMine(OrderOwner.member(userId), orderNo);
    }

    @Transactional(readOnly = true)
    public OrderResponse getMine(OrderOwner owner, String orderNo) {
        Order order = requireOrder(owner, orderNo);
        List<OrderItem> items = orderItemRepository.findByOrderIdOrderByIdAsc(order.getId());
        return OrderResponse.of(order, items, thumbnailsOf(items));
    }

    /**
     * 주문 항목들의 상품 사진 — 상품 id → 대표이미지 키.
     *
     * <p>주문 항목은 주문 당시를 복사한 스냅샷이라 사진을 들고 있지 않다. 그래서 상품을
     * 한 번 더 읽는다 — 한 번에 모두(in 절), 항목마다 따로가 아니다.
     *
     * <p>사진은 <b>스냅샷으로 두지 않는다.</b> 금액·상품명은 분쟁의 근거라 굳혀야 하지만,
     * 사진까지 복사해 두면 상품 사진을 바꿀 때마다 지나간 주문이 옛 사진에 묶인다.
     * 지워진 상품은 비어 있고, 화면은 사진 없는 자리로 그린다.
     */
    private Map<Long, String> thumbnailsOf(List<OrderItem> items) {
        List<Long> productIds = items.stream()
                .map(OrderItem::getProductId)
                .filter(java.util.Objects::nonNull)
                .distinct()
                .toList();
        if (productIds.isEmpty()) {
            return Map.of();
        }
        return productRepository.findAllById(productIds).stream()
                .filter(product -> product.getThumbnailKey() != null)
                .collect(Collectors.toMap(Product::getId, Product::getThumbnailKey));
    }

    /** 조회용. 남의 주문이면 404 다. 상태를 바꿀 때는 {@link #requireOrderForUpdate} 를 쓴다. */
    @Transactional(readOnly = true)
    public Order requireOrder(Long userId, String orderNo) {
        return requireOrder(OrderOwner.member(userId), orderNo);
    }

    @Transactional(readOnly = true)
    public Order requireOrder(OrderOwner owner, String orderNo) {
        Order order = orderRepository.findByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        order.requireOwnedBy(owner);
        return order;
    }

    /**
     * 상태를 바꾸려고 읽는다 — 주문 행을 잠근다. 결제·취소가 함께 쓴다.
     *
     * <p>결제 승인과 취소가 같은 순간에 같은 주문을 읽으면, 취소가 재고를 돌려준 뒤에
     * 승인이 「결제 완료」로 덮는다. 잠가 두면 뒤에 온 쪽이 앞의 결과를 보고 멈춘다.
     * 이유는 {@code OrderRepository.findForUpdateByOrderNo} 주석 참조.
     */
    @Transactional
    public Order requireOrderForUpdate(Long userId, String orderNo) {
        return requireOrderForUpdate(OrderOwner.member(userId), orderNo);
    }

    @Transactional
    public Order requireOrderForUpdate(OrderOwner owner, String orderNo) {
        Order order = orderRepository.findForUpdateByOrderNo(orderNo)
                .orElseThrow(() -> new BusinessException(ErrorCode.ORDER_NOT_FOUND));
        order.requireOwnedBy(owner);
        return order;
    }

    // =================================================================
    // 취소
    // =================================================================

    /** 결제 전 주문을 고객이 스스로 취소한다. 가져갔던 재고를 돌려준다. */
    @Transactional
    public OrderResponse cancel(Long userId, String orderNo) {
        return cancel(OrderOwner.member(userId), orderNo);
    }

    @Transactional
    public OrderResponse cancel(OrderOwner owner, String orderNo) {
        Order order = requireOrderForUpdate(owner, orderNo);
        List<OrderItem> items = orderItemRepository.findByOrderIdOrderByIdAsc(order.getId());

        order.cancel();
        restoreStock(items);

        log.info("[ORDER] 주문 취소 orderNo={} {}", orderNo, owner.describe());
        return OrderResponse.of(order, items);
    }

    /**
     * 가져갔던 재고를 돌려준다. 결제 실패에서도 쓴다.
     *
     * <p>옵션이 사라졌으면 건너뛰고 로그만 남긴다 — 돌려줄 곳이 없다고 취소 자체가 실패하면
     * 고객은 취소도 못 하는 주문을 갖게 된다. 그 경우 재고는 사람이 맞춘다.
     */
    @Transactional
    public void restoreStock(List<OrderItem> items) {
        // 돌려줄 옵션을 먼저 잠근다. 같은 순간의 주문(차감)과 겹치면 한쪽이 지워진다.
        lockOptions(items.stream().map(OrderItem::getOptionId).toList());
        for (OrderItem item : items) {
            if (item.getOptionId() == null) {
                log.warn("[ORDER] 옵션 id 가 없어 재고를 돌려주지 못했습니다. orderItemId={}", item.getId());
                continue;
            }
            optionRepository.findById(item.getOptionId()).ifPresentOrElse(
                    option -> option.restoreStock(item.getQuantity()),
                    () -> log.warn("[ORDER] 재고를 돌려줄 옵션이 없습니다. orderItemId={} optionId={}",
                            item.getId(), item.getOptionId()));
        }
    }

    @Transactional(readOnly = true)
    public List<OrderItem> itemsOf(Long orderId) {
        return orderItemRepository.findByOrderIdOrderByIdAsc(orderId);
    }

    // =================================================================
    // 내부
    // =================================================================

    private List<CartItem> cartItemsOf(Long userId) {
        Cart cart = cartRepository.findByUserId(userId).orElse(null);
        return cart == null ? List.of()
                : cartItemRepository.findByCartIdOrderByAddedAtAscIdAsc(cart.getId());
    }

    /**
     * 배송비. {@code FREE_SHIPPING_THRESHOLD} 이상이면 0.
     *
     * <p>기준이 0 이면 "항상 무료"다 (V1 주석). 0 을 "기준 없음"으로 읽어 유료로 처리하면
     * 지금 설정(둘 다 0)에서 배송비가 붙는다.
     *
     * <p>장바구니도 이 메서드를 쓴다. 화면이 "무료"를 글자로 박아 두면, 배송비를 받기로
     * 한 날 설정만 바꿔서는 화면이 따라오지 않고 <b>장바구니는 무료라는데 주문서에서
     * 돈이 붙는다.</b> 두 화면이 같은 계산을 지나야 한다.
     */
    public BigDecimal shippingFeeFor(BigDecimal itemsTotal) {
        BigDecimal fee = settingService.getDecimal("SHIPPING_FEE", BigDecimal.ZERO);
        if (fee.signum() <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal threshold = settingService.getDecimal("FREE_SHIPPING_THRESHOLD", BigDecimal.ZERO);
        if (threshold.signum() > 0 && itemsTotal.compareTo(threshold) >= 0) {
            return BigDecimal.ZERO;
        }
        return fee;
    }

    /**
     * 주문번호를 붙여 저장한다 — {@code HS20260928-000123}.
     *
     * <p>PG 에도 이 번호가 올라간다. 사람이 전화로 읽을 수 있어야 해서 UUID 를 쓰지 않는다.
     * 대신 순번이라 동시 요청이 같은 번호를 집을 수 있어, 유니크 위반이면 다시 센다.
     */
    private Order saveWithOrderNo(Long userId, GuestOrderer orderer,
                                  BigDecimal itemsTotal, BigDecimal shippingFee,
                                  OrderCreateRequest request, PaymentMethod paymentMethod,
                                  String depositorName, OffsetDateTime depositDueAt) {
        String prefix = ORDER_NO_PREFIX + LocalDate.now().format(ORDER_NO_DATE) + "-";
        DataIntegrityViolationException last = null;

        for (int attempt = 0; attempt < ORDER_NO_RETRY; attempt++) {
            long todayCount = orderRepository.countByOrderNoStartingWith(prefix);
            String orderNo = prefix + String.format("%06d", todayCount + 1 + attempt);
            try {
                Order order = Order.create(orderNo, userId,
                        itemsTotal, shippingFee,
                        request.receiverName().trim(), request.receiverPhone().trim(),
                        request.zipcode().trim(), request.address1().trim(),
                        blankToNull(request.address2()), blankToNull(request.orderMemo()),
                        request.withdrawalConsent(), request.refundPolicyId(),
                        paymentMethod, depositorName, depositDueAt);
                if (orderer != null) {
                    order.assignGuest(orderer.name(), orderer.phone(), orderer.email());
                }
                return orderRepository.saveAndFlush(order);
            } catch (DataIntegrityViolationException e) {
                last = e;
                log.warn("[ORDER] 주문번호 충돌 {}. 다시 채번한다 ({}회차)", orderNo, attempt + 1);
            }
        }
        throw last;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
