import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { PageFrame } from "@/components/portal/PortalShell";
import { Button } from "@/components/ui/button";
import { FactSkeleton } from "@/components/ui/skeleton";
import { BusyDots, PanelCover } from "@/components/ui/busy";
import { PinField } from "@/components/ui/pin-field";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { pinStorage } from "@/lib/api";
import { effectiveRole } from "@/lib/tabletRole";
import { fetchSettings, saveShop, setPin } from "@/store/slices/stationSlice";

export default function Settings() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const settings = useAppSelector((s) => s.station.settings);

  useEffect(() => {
    void dispatch(fetchSettings());
  }, [dispatch]);

  const tenant = settings?.tenant;
  const values = settings?.settings;
  const [note, setNote] = useState("");
  const [ownPin, setOwnPin] = useState("");
  const [ownCurrent, setOwnCurrent] = useState("");
  const [pinSaving, setPinSaving] = useState(false);
  const [shopSaving, setShopSaving] = useState(false);
  const user = useAppSelector((state) => state.auth.user);
  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  const role = effectiveRole(user, pin?.role || null);
  const canEditShop = (!pin?.role && user?.platformRole === "platform_owner") || role === "owner";
  const waiting = !settings;

  return (
    <div className="min-w-0 max-w-3xl">
      <PageFrame title={t("settings.title")} lead={t("settings.lead")} />
      {waiting ? <div role="status" aria-busy="true" aria-label={t("portal.loading")}><FactSkeleton /></div> : null}
      {waiting ? null : <dl className="grid gap-4 border border-border bg-card p-5 sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t("fields.station")}</dt>
          <dd className="mt-1 font-semibold">{String(tenant?.name ?? "—")}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t("settings.timezone")}</dt>
          <dd className="mt-1 font-semibold">{String(tenant?.timezone ?? "—")}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t("settings.version")}</dt>
          <dd className="mt-1 font-semibold">{values?.app_version ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t("estimator.rate")}</dt>
          <dd className="mt-1 font-semibold">{values?.overall_initial_fail_rate ? `${values.overall_initial_fail_rate}%` : "—"}</dd>
        </div>
      </dl>}
      {waiting ? null : <>
      <form
        className="relative mt-6 grid max-w-md gap-3 border border-border bg-card p-4"
        onSubmit={async (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          setPinSaving(true);
          const result = await dispatch(setPin({
            pin: ownPin,
            currentPin: ownCurrent || undefined,
          }));
          setPinSaving(false);
          setNote(setPin.fulfilled.match(result) ? t("day.saved") : String(result.payload || ""));
          if (setPin.fulfilled.match(result)) {
            setOwnPin("");
            setOwnCurrent("");
            void dispatch(fetchSettings());
          }
        }}
      >
        <PanelCover show={pinSaving} label={t("grid.saving")} />
        <h2 className="font-bold">{t("pin.set")}</h2>
        <PinField name="currentPin" value={ownCurrent} onChange={setOwnCurrent} placeholder={t("pin.current")} />
        <PinField name="ownPin" value={ownPin} onChange={setOwnPin} required placeholder={t("pin.label")} />
        <Button type="submit" className="relative h-12 overflow-hidden" disabled={pinSaving}>
          {pinSaving ? <BusyDots label={t("grid.saving")} /> : t("pin.set")}
        </Button>
      </form>
      {canEditShop ? <form
        className="relative mt-4 grid max-w-md gap-3 border border-border bg-card p-4"
        onSubmit={async (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setShopSaving(true);
          const result = await dispatch(saveShop({
            shopType: String(data.get("shopType") || "star"),
            serviceMode: String(data.get("serviceMode") || "smog") as "smog" | "safety",
            ardNumber: String(data.get("ard") || ""),
            noSaleDailyLimit: Number(data.get("limit") || 3),
            idleLockMinutes: Number(data.get("idle") || 5),
          }));
          setShopSaving(false);
          setNote(saveShop.fulfilled.match(result) ? t("day.saved") : String(result.payload || ""));
          if (saveShop.fulfilled.match(result)) void dispatch(fetchSettings());
        }}
      >
        <PanelCover show={shopSaving} label={t("grid.saving")} />
        <h2 className="font-bold">{t("shop.save")}</h2>
        <label className="grid gap-1 text-sm font-semibold">
          {t("shop.type")}
          <select name="shopType" defaultValue={String(tenant?.shop_type || "star")} className="h-11 border border-input bg-background px-2 font-normal">
            <option value="star">{t("shop.star")}</option>
            <option value="non_star">{t("shop.nonStar")}</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          {t("shop.serviceMode")}
          <select name="serviceMode" defaultValue={String(tenant?.service_mode || "smog")} className="h-11 border border-input bg-background px-2 font-normal">
            <option value="smog">{t("shop.modeSmog")}</option>
            <option value="safety">{t("shop.modeSafety")}</option>
          </select>
        </label>
        <input name="ard" defaultValue={String(tenant?.ard_number || "")} placeholder={t("shop.ard")} className="h-11 border border-input bg-background px-3" />
        <div className="field-hint-wrap grid gap-1">
          <label className="grid gap-1 text-sm font-semibold" htmlFor="shop-limit">
            {t("shop.limit")}
            <input id="shop-limit" name="limit" inputMode="numeric" defaultValue={String(tenant?.no_sale_daily_limit || 3)} placeholder={t("shop.limit")} aria-describedby="shop-limit-hint" className="h-11 border border-input bg-background px-3 font-normal" />
          </label>
          <p id="shop-limit-hint" className="field-hint">{t("hints.limit")}</p>
        </div>
        <div className="field-hint-wrap grid gap-1">
          <label className="grid gap-1 text-sm font-semibold" htmlFor="shop-idle">
            {t("shop.idle")}
            <input id="shop-idle" name="idle" inputMode="numeric" defaultValue={String(tenant?.idle_lock_minutes || 5)} aria-describedby="shop-idle-hint" className="h-12 border border-input bg-background px-3 font-normal" />
          </label>
          <p id="shop-idle-hint" className="field-hint">{t("hints.idle")}</p>
        </div>
        <Button type="submit" className="relative h-12 overflow-hidden" disabled={shopSaving}>
          {shopSaving ? <BusyDots label={t("grid.saving")} /> : t("shop.save")}
        </Button>
      </form> : null}
      </>}
      {note ? <p className="mt-3 text-sm text-muted-foreground">{note}</p> : null}
      <h2 className="mt-8 text-lg font-bold">{t("settings.rolesTitle")}</h2>
      <ul className="mt-3 grid gap-2 text-sm text-muted-foreground">
        <li>{t("settings.owner")}</li>
        <li>{t("settings.manager")}</li>
        <li>{t("settings.technician")}</li>
        <li>{t("settings.viewer")}</li>
        <li>{t("settings.platform")}</li>
      </ul>
    </div>
  );
}
