import { FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { consoleLock, holdConsole, pinStorage } from "@/lib/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { verifyPin } from "@/store/slices/stationSlice";

type Props = {
  shopName: string;
  timeZone: string;
  minutes: number;
  canLock?: boolean;
};

const lockWaiters = new Set<() => void>();

export function requestTabletLock() {
  lockWaiters.forEach((waiter) => waiter());
}

function clockLabel(timeZone: string) {
  const options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: timeZone || "America/Los_Angeles" }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(new Date());
  }
}

export default function TabletLock({ shopName, timeZone, minutes, canLock = true }: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const locked = useSyncExternalStore(consoleLock.subscribe, consoleLock.snapshot, consoleLock.snapshot);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => clockLabel(timeZone));
  const canLockRef = useRef(canLock);
  canLockRef.current = canLock;

  useEffect(() => {
    const waiter = () => {
      if (!canLockRef.current) return;
      pinStorage.clear();
      setPin("");
      setError("");
      holdConsole();
    };
    lockWaiters.add(waiter);
    return () => {
      lockWaiters.delete(waiter);
    };
  }, []);

  useEffect(() => {
    if (!canLock || locked) return;
    const idleMs = Math.min(60, Math.max(1, minutes || 5)) * 60 * 1000;
    let timer = window.setTimeout(requestTabletLock, idleMs);
    const bump = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(requestTabletLock, idleMs);
    };
    const events = ["pointerdown", "keydown", "touchstart", "scroll"] as const;
    events.forEach((name) => window.addEventListener(name, bump, { passive: true, capture: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, bump, { capture: true }));
    };
  }, [canLock, locked, minutes]);

  useEffect(() => {
    if (!locked) return;
    const tick = window.setInterval(() => setNow(clockLabel(timeZone)), 1000);
    return () => window.clearInterval(tick);
  }, [locked, timeZone]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) {
      setError(t("pin.invalid"));
      return;
    }
    setBusy(true);
    setError("");
    const result = await dispatch(verifyPin(pin));
    setBusy(false);
    if (verifyPin.fulfilled.match(result)) {
      const personal = Boolean(user) && user?.platformRole !== "platform_owner" && user?.role !== "owner";
      if (personal && String(result.payload.userId) !== String(user?.id)) {
        pinStorage.clear();
        setError(t("pin.invalid"));
        return;
      }
      setPin("");
      consoleLock.clear();
      return;
    }
    setError(String(result.payload || t("pin.invalid")));
  };

  const press = (digit: string) => {
    setPin((current) => (current.length >= 6 ? current : `${current}${digit}`));
  };

  if (!locked) return null;

  return (
    <div className="tablet-lock" role="dialog" aria-modal="true" aria-label={t("pin.lockTitle")}>
      <form onSubmit={submit} className="tablet-lock-card">
        <p className="tablet-lock-kicker">{shopName}</p>
        <p className="tablet-lock-clock">{now}</p>
        <h2 className="tablet-lock-title">{t("pin.lockTitle")}</h2>
        <p className="tablet-lock-help">{t("pin.lockHelp")}</p>
        <p className="tablet-lock-rule">{t("hints.pin")}</p>
        <p className="tablet-lock-dots" aria-hidden>
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index} className={index < pin.length ? "is-on" : ""} />
          ))}
        </p>
        <div className="tablet-lock-pad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
            <button key={digit} type="button" onClick={() => press(digit)}>
              {digit}
            </button>
          ))}
          <button type="button" onClick={() => setPin((current) => current.slice(0, -1))} aria-label={t("pin.back")}>
            ⌫
          </button>
          <button type="button" onClick={() => press("0")}>
            0
          </button>
          <button type="submit" disabled={busy}>
            {busy ? t("pin.checking") : t("pin.continue")}
          </button>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </form>
    </div>
  );
}
