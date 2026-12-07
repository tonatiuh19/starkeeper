import { useEffect, useSyncExternalStore } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PageFrame } from "@/components/portal/PortalShell";
import { buttonVariants } from "@/components/ui/button";
import { BaySkeleton, StatSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { pinStorage } from "@/lib/api";
import { technicianLimited } from "@/lib/tabletRole";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchDashboard } from "@/store/slices/stationSlice";

export default function Dashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { dashboard, dashboardLoading, error } = useAppSelector((s) => s.station);
  const user = useAppSelector((s) => s.auth.user);
  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  const tenant = user?.tenantName;
  const bay = dashboard?.bay ?? [];
  const stuck = dashboard?.stuck;
  const limited = technicianLimited(user, pin?.role || null);
  const showStuck = Boolean(stuck) && !limited;
  const waiting = dashboardLoading && !dashboard;

  useEffect(() => {
    void dispatch(fetchDashboard());
  }, [dispatch, pin?.userId]);

  return (
    <div className="min-w-0">
      <PageFrame
        title={tenant || t("dashboard.hello")}
        lead={t("dashboard.lead")}
        action={
          <Link to="/admin/check-in" className={cn(buttonVariants({ size: "lg" }), "h-12")}>
            {t("dashboard.checkIn")}
          </Link>
        }
      />
      {error ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}
      {waiting && !limited ? (
        <div role="status" aria-busy="true" aria-label={t("portal.loading")}>
          <StatSkeleton />
        </div>
      ) : null}
      {showStuck && stuck ? (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Link to="/admin/day" className="min-w-0 border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">{t("dashboard.noSales")}</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{stuck.noSales}</p>
          </Link>
          <Link to="/admin/receipts" className="min-w-0 border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">{t("dashboard.discounts")}</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{stuck.pendingDiscounts}</p>
          </Link>
          <Link to="/admin/reminders" className="min-w-0 border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">{t("dashboard.dueReminders")}</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{stuck.remindersDue}</p>
          </Link>
        </div>
      ) : null}
      <h2 className="mb-3 text-lg font-bold">{t("dashboard.bay")}</h2>
      {waiting ? (
        <div role="status" aria-busy="true" aria-label={t("portal.loading")}>
          <BaySkeleton />
        </div>
      ) : null}
      {!waiting && bay.length === 0 ? <p className="text-sm text-muted-foreground">{t("dashboard.bayEmpty")}</p> : null}
      <div className="grid gap-3">
        {bay.map((car) => (
          <button
            key={car.id}
            type="button"
            className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border border-border bg-card p-4 text-left shadow-[4px_4px_0_0_hsl(var(--star))]"
            onClick={() => navigate("/admin/inspections", { state: { visitId: car.id } })}
          >
            <span className="min-w-0">
              <span className="block text-lg font-bold">{car.plate}</span>
              <span className="block text-sm text-muted-foreground">
                {`${car.firstName} ${car.lastName}`.trim()}
              </span>
            </span>
            <span className="text-sm font-semibold">{t(`status.${car.result || car.status}`, { defaultValue: car.status })}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
