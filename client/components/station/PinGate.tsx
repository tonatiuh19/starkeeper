import { FormEvent, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { pinStorage } from "@/lib/api";
import { useAppDispatch } from "@/store/hooks";
import { verifyPin } from "@/store/slices/stationSlice";

export default function PinGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [ready, setReady] = useState(() => Boolean(pinStorage.read()));
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = pinStorage.name();

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) {
      setError(t("pin.invalid"));
      return;
    }
    setBusy(true);
    setError("");
    const result = await dispatch(verifyPin(pin));
    setBusy(false);
    if (verifyPin.fulfilled.match(result)) {
      setPin("");
      setReady(true);
      return;
    }
    setError(String(result.payload || t("pin.invalid")));
  };

  if (!ready) {
    return (
      <form onSubmit={onSubmit} className="mx-auto grid min-w-0 max-w-md gap-4 border border-border bg-card p-5 shadow-[4px_4px_0_0_hsl(var(--star))]">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-star">{t("pin.step")}</p>
        <h2 className="text-2xl font-bold">{t("pin.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("pin.help")}</p>
        <label className="grid gap-1 text-sm font-semibold" htmlFor="station-pin">
          {t("pin.label")}
          <input
            id="station-pin"
            inputMode="numeric"
            autoComplete="off"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
            className="h-12 border border-input bg-background px-3 font-mono text-lg tracking-[0.3em]"
          />
        </label>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" className="h-12" disabled={busy}>
          {busy ? t("pin.checking") : t("pin.continue")}
        </Button>
      </form>
    );
  }

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">
          {t("pin.acting")} <span className="font-semibold text-foreground">{name}</span>
        </p>
        <button
          type="button"
          className="font-semibold text-primary"
          onClick={() => {
            pinStorage.clear();
            setReady(false);
          }}
        >
          {t("pin.switch")}
        </button>
      </div>
      {children}
    </div>
  );
}
