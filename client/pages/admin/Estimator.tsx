import { FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageFrame } from "@/components/portal/PortalShell";
import { Button } from "@/components/ui/button";
import { FactSkeleton } from "@/components/ui/skeleton";
import { BusyDots } from "@/components/ui/busy";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { estimateYear } from "@/store/slices/stationSlice";

export default function Estimator() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { estimate, estimateLoading, error } = useAppSelector((s) => s.station);
  const [year, setYear] = useState("");
  const [localError, setLocalError] = useState("");

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const value = Number(year);
    if (!year.trim() || !Number.isInteger(value)) {
      setLocalError(t("estimator.yearRequired"));
      return;
    }
    setLocalError("");
    void dispatch(estimateYear(value));
  };

  return (
    <div className="min-w-0">
      <PageFrame title={t("estimator.title")} lead={t("estimator.lead")} />
      <form onSubmit={onSubmit} className="flex max-w-md flex-col gap-3 sm:flex-row sm:items-start">
        <div className="field-hint-wrap grid min-w-0 flex-1 gap-1">
          <label className="grid min-w-0 gap-1 text-sm font-semibold" htmlFor="estimate-year">
            {t("estimator.year")}
            <input
              id="estimate-year"
              inputMode="numeric"
              value={year}
              onChange={(event) => setYear(event.target.value)}
              aria-describedby="estimate-year-hint"
              className="h-12 border border-input bg-card px-3 font-normal"
            />
          </label>
          <p id="estimate-year-hint" className="field-hint">{t("hints.year")}</p>
        </div>
        <Button type="submit" className="relative h-12 shrink-0 overflow-hidden sm:mt-6" disabled={estimateLoading}>
          {estimateLoading ? <BusyDots label={t("grid.saving")} /> : t("estimator.lookUp")}
        </Button>
      </form>
      {localError || error ? <p className="mt-4 text-sm text-destructive">{localError || error}</p> : null}
      {estimateLoading ? (
        <div className="mt-6 max-w-2xl" role="status" aria-busy="true" aria-label={t("portal.loading")}>
          <FactSkeleton />
        </div>
      ) : null}
      {!estimateLoading && estimate ? (
        <dl className="mt-6 grid max-w-2xl gap-4 border border-border bg-card p-5 sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t("estimator.testType")}</dt>
            <dd className="mt-1 font-semibold">{estimate.testType ?? t("estimator.notSubject")}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t("estimator.rate")}</dt>
            <dd className="mt-1 font-semibold">{estimate.failRatePct == null ? "—" : `${estimate.failRatePct}%`}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t("estimator.risk")}</dt>
            <dd className="mt-1 font-semibold">{estimate.riskLevel ? t(`risk.${estimate.riskLevel}`) : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">{t("estimator.matched")}</dt>
            <dd className="mt-1 font-semibold">{estimate.matchedYear ?? "—"}</dd>
          </div>
          <p className="text-sm text-muted-foreground sm:col-span-2">{estimate.note}</p>
          {estimate.subject ? <p className="text-sm text-muted-foreground sm:col-span-2">{t("estimator.exemptNote")}</p> : null}
        </dl>
      ) : null}
    </div>
  );
}
