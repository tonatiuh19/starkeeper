import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { PageFrame } from "@/components/portal/PortalShell";
import { Button } from "@/components/ui/button";
import { LinesSkeleton } from "@/components/ui/skeleton";
import { BusyDots, PanelCover } from "@/components/ui/busy";
import { pinStorage } from "@/lib/api";
import { effectiveRole } from "@/lib/tabletRole";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { closeCash, fetchDay, punchClock } from "@/store/slices/stationSlice";

export default function DayBoard() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const day = useAppSelector((state) => state.station.day);
  const user = useAppSelector((state) => state.auth.user);
  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  const role = effectiveRole(user, pin?.role || null);
  const canClose = (!pin?.role && user?.platformRole === "platform_owner") || role === "owner" || role === "manager";
  const [message, setMessage] = useState("");
  const [punching, setPunching] = useState<"in" | "out" | "">("");
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    void dispatch(fetchDay());
  }, [dispatch]);

  const waiting = !day;
  const noSales = (day?.noSales as { first_name?: string; last_name?: string; total?: number; alert?: boolean }[]) || [];
  const technicians = (day?.technicians as { userId: number; firstName: string; lastName: string; decided: number; passRate: number; review: boolean }[]) || [];
  const gaps = (day?.lookupGaps as { id: number; plate: string; vin: string }[]) || [];

  const finish = (ok: boolean, text: string) => {
    setMessage(text);
    if (ok) void dispatch(fetchDay());
  };

  return (
    <div className="min-w-0">
      <PageFrame title={t("day.title")} lead={t("day.lead")} />
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <section className="border border-border bg-card p-4">
            <h2 className="font-bold">{t("day.noSales")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("day.noSaleHelp", { limit: String(day?.noSaleLimit ?? 3) })}</p>
            {waiting ? <div role="status" aria-busy="true" aria-label={t("portal.loading")}><LinesSkeleton /></div> : (
            <ul className="mt-3 grid gap-2 text-sm">
              {noSales.length ? noSales.map((row) => (
                <li key={`${row.first_name}-${row.total}`}>
                  {row.first_name} {row.last_name}: {row.total}
                  {row.alert ? ` · ${t("day.alert")}` : ""}
                </li>
              )) : <li>{t("grid.empty")}</li>}
            </ul>
            )}
          </section>
          <section className="border border-border bg-card p-4">
            <h2 className="font-bold">{t("day.techs")}</h2>
            {waiting ? <div role="status" aria-busy="true" aria-label={t("portal.loading")}><LinesSkeleton /></div> : (
            <ul className="mt-3 grid gap-2 text-sm">
              {technicians.length ? technicians.map((row) => (
                <li key={row.userId}>
                  {row.firstName} {row.lastName}: {Math.round(row.passRate * 100)}%
                  {row.review ? ` · ${t("day.review")}` : ""}
                </li>
              )) : <li>{t("grid.empty")}</li>}
            </ul>
            )}
          </section>
          <section className="border border-border bg-card p-4">
            <h2 className="font-bold">{t("day.gaps")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("day.gapHelp")}</p>
            {waiting ? <div role="status" aria-busy="true" aria-label={t("portal.loading")}><LinesSkeleton /></div> : (
            <ul className="mt-3 grid gap-2 text-sm">
              {gaps.length ? gaps.map((row) => <li key={row.id}>{row.plate} · {row.vin}</li>) : <li>{t("grid.empty")}</li>}
            </ul>
            )}
          </section>
          <section className="relative grid gap-3 border border-border bg-card p-4">
            <PanelCover show={Boolean(punching) || closing} label={t("grid.saving")} />
            <h2 className="font-bold">{t("day.clock")}</h2>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="relative h-12 overflow-hidden" disabled={Boolean(punching)} onClick={() => { setPunching("in"); void dispatch(punchClock("in")).then((result) => { setPunching(""); finish(punchClock.fulfilled.match(result), punchClock.fulfilled.match(result) ? t("day.saved") : String(result.payload || "")); }); }}>{punching === "in" ? <BusyDots label={t("grid.saving")} /> : t("day.in")}</Button>
              <Button type="button" variant="outline" className="relative h-12 overflow-hidden" disabled={Boolean(punching)} onClick={() => { setPunching("out"); void dispatch(punchClock("out")).then((result) => { setPunching(""); finish(punchClock.fulfilled.match(result), punchClock.fulfilled.match(result) ? t("day.saved") : String(result.payload || "")); }); }}>{punching === "out" ? <BusyDots label={t("grid.saving")} /> : t("day.out")}</Button>
            </div>
            {canClose ? (
            <>
            <h2 className="mt-2 font-bold">{t("day.cash")}</h2>
            <form
              className="grid gap-2 sm:grid-cols-2"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                setClosing(true);
                void dispatch(closeCash({
                  businessDate: String(data.get("businessDate") || ""),
                  cashCents: Math.round(Number(data.get("cash") || 0) * 100),
                  cardCents: Math.round(Number(data.get("card") || 0) * 100),
                })).then((result) => {
                  setClosing(false);
                  finish(closeCash.fulfilled.match(result), closeCash.fulfilled.match(result) ? t("day.saved") : String(result.payload || ""));
                });
              }}
            >
              <input name="businessDate" type="date" required className="h-11 border border-input bg-background px-2" />
              <input name="cash" inputMode="decimal" placeholder={t("day.cashAmount")} className="h-11 border border-input bg-background px-2" />
              <input name="card" inputMode="decimal" placeholder={t("day.cardAmount")} className="h-11 border border-input bg-background px-2" />
              <Button type="submit" className="relative h-12 overflow-hidden" disabled={closing}>
                {closing ? <BusyDots label={t("grid.saving")} /> : t("day.close")}
              </Button>
            </form>
            </>
            ) : null}
            {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
          </section>
        </div>
    </div>
  );
}
