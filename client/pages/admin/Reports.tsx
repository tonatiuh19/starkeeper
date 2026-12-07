import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { PageFrame } from "@/components/portal/PortalShell";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchReports } from "@/store/slices/stationSlice";

export default function Reports() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { reports, reportsLoading, error } = useAppSelector((s) => s.station);

  useEffect(() => {
    void dispatch(fetchReports());
  }, [dispatch]);

  const waiting = reportsLoading && !reports;
  const cards = [
    { label: t("reports.customers"), value: reports?.customers },
    { label: t("reports.vehicles"), value: reports?.vehicles },
    { label: t("reports.visits"), value: reports?.visits },
    { label: t("dashboard.today"), value: reports?.checkedInToday },
    { label: t("dashboard.awaiting"), value: reports?.awaitingInspection },
    { label: t("dashboard.reminders"), value: reports?.openReminders },
    {
      label: t("reports.issued"),
      value: reports ? `$${(reports.issuedReceiptsCents / 100).toFixed(2)}` : undefined,
    },
  ];

  return (
    <div className="min-w-0">
      <PageFrame title={t("reports.title")} lead={t("reports.lead")} />
      {error ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3" role={waiting ? "status" : undefined} aria-busy={waiting || undefined} aria-label={waiting ? t("portal.loading") : undefined}>
        {cards.map((card) => (
          <div key={card.label} className="min-w-0 border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">{card.label}</p>
            {waiting ? <Skeleton className="mt-2 h-8 w-16" /> : <p className="mt-2 text-2xl font-bold tabular-nums">{card.value ?? 0}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
