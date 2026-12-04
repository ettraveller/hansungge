'use client';

import { useEffect, useState } from 'react';

import { confirmGuestCode, sendGuestCode } from '@/api/guest';
import { Notice } from '@/components/auth/Notice';
import { ApiError } from '@/types/api';
import { formatPhoneInput } from '@/utils/format';
import styles from '@/components/auth/auth.module.css';

const RESEND_SECONDS = 60;

/**
 * 비회원 휴대폰 인증 — 번호를 적고, 문자로 받은 인증번호를 넣는다.
 *
 * <p>통과하면 세션이 열리고({@code guestSession}), 이 패널을 감싼 문지기가 안쪽 화면을
 * 그린다. 그래서 여기에는 "통과한 뒤 어디로 간다"가 없다.
 *
 * <p>주문하려는 사람과 주문을 찾으려는 사람이 같은 패널을 쓴다. 묻는 것이 같다 —
 * "이 번호가 당신 것인가".
 */
export function GuestVerifyPanel({ submitLabel = '인증하고 계속' }: { submitLabel?: string }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<'send' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(0);

  // 재발송 카운트다운. 화면이 서버보다 먼저 「다시 받기」를 열면 429 만 받는다.
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setTimeout(() => setRemaining((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  const digits = phone.replace(/\D/g, '');
  const phoneOk = /^01\d{8,9}$/.test(digits);

  const fail = (e: unknown) =>
    setError(e instanceof ApiError ? e.message : '잠시 후 다시 시도해 주세요.');

  const send = async () => {
    if (!phoneOk || busy) return;
    setBusy('send');
    setError(null);
    try {
      await sendGuestCode(digits);
      setSent(true);
      setCode('');
      setRemaining(RESEND_SECONDS);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    if (!sent || code.trim().length < 4 || busy) return;
    setBusy('verify');
    setError(null);
    try {
      await confirmGuestCode(digits, code.trim());
      // 세션이 열렸다. 바깥 문지기가 다시 그린다.
    } catch (e) {
      fail(e);
      setBusy(null);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void (sent ? verify() : send());
      }}
    >
      {error && (
        <Notice tone="error" title="인증하지 못했습니다">
          {error}
        </Notice>
      )}

      <div className={styles.field}>
        <label className={styles.label} htmlFor="guest-phone">
          휴대폰번호
        </label>
        <input
          id="guest-phone"
          className={styles.input}
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder="010-1234-5678"
          value={phone}
          // 번호를 고치면 받은 인증번호는 그 번호의 것이 아니다. 처음으로 돌린다.
          onChange={(e) => {
            setPhone(formatPhoneInput(e.target.value));
            setSent(false);
            setCode('');
          }}
          maxLength={13}
        />
      </div>

      {sent && (
        <div className={styles.field}>
          <label className={styles.label} htmlFor="guest-code">
            인증번호
          </label>
          <input
            id="guest-code"
            className={`${styles.input} ${styles.codeInput}`}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="문자로 받은 6자리"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus
          />
          <span className={styles.hint}>
            문자가 오지 않으면 번호를 확인하신 뒤 다시 받아 주세요.{' '}
            <button
              type="button"
              className={styles.ghost}
              style={{ display: 'inline', width: 'auto', padding: '2px 8px', minHeight: 0 }}
              disabled={remaining > 0 || busy != null}
              onClick={() => void send()}
            >
              {remaining > 0 ? `다시 받기 (${remaining}초)` : '다시 받기'}
            </button>
          </span>
        </div>
      )}

      <button
        type="submit"
        className={styles.primary}
        disabled={busy != null || (sent ? code.trim().length < 4 : !phoneOk)}
      >
        {!sent
          ? busy === 'send'
            ? '보내는 중…'
            : '인증번호 받기'
          : busy === 'verify'
            ? '확인 중…'
            : submitLabel}
      </button>
    </form>
  );
}
