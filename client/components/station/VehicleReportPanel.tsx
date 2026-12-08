import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { BusyDots } from "@/components/ui/busy";
import { useAppDispatch } from "@/store/hooks";
import {
  createVehicleReport,
  fetchVehicleReportHtml,
  fetchVehicleReports,
  type VehicleReportRow,
} from "@/store/slices/stationSlice";

type Props = { visitId: number; customerName: string; canRun: boolean };

/** AutoCheck on a visit: the customer asks, staff confirm, StarKeeper sends the VIN only and prints the report. */
export default function VehicleReportPanel({
  visitId,
  customerName,
  canRun,
}: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [rows, setRows] = useState<VehicleReportRow[]>([]);
  const [mode, setMode] = useState<"sandbox" | "live">("sandbox");
  const [name, setName] = useState(customerName);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const load = async () => {
    const result = await dispatch(fetchVehicleReports(visitId));
    if (fetchVehicleReports.fulfilled.match(result)) {
      setRows(result.payload.data);
      setMode(result.payload.mode);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitId]);

  const print = async (id: number) => {
    const result = await dispatch(fetchVehicleReportHtml(id));
    if (!fetchVehicleReportHtml.fulfilled.match(result)) {
      setNote(String(result.payload || t("vehicleReport.failed")));
      return;
    }
    const url = URL.createObjectURL(
      new Blob([result.payload], { type: "text/html" }),
    );
    const win = window.open(url, "_blank");
    if (win) win.addEventListener("load", () => win.print(), { once: true });
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const run = async () => {
    setBusy(true);
    setNote("");
    const result = await dispatch(
      createVehicleReport({ visitId, consentName: name.trim() }),
    );
    setBusy(false);
    if (createVehicleReport.fulfilled.match(result)) {
      setConsent(false);
      setNote(t("vehicleReport.ready"));
      await load();
      await print(result.payload.id);
    } else setNote(String(result.payload || t("vehicleReport.failed")));
  };

  return (
    <section
      className="grid gap-2 border-t border-border pt-3"
      data-testid="vehicle-report"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold">{t("vehicleReport.title")}</h3>
        {mode === "sandbox" ? (
          <span className="border border-destructive px-1.5 py-0.5 text-[11px] font-bold uppercase text-destructive">
            {t("vehicleReport.sandbox")}
          </span>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{t("vehicleReport.lead")}</p>
      {rows.map((row) => (
        <div
          key={row.id}
          className="flex flex-wrap items-center justify-between gap-2 border border-border p-2 text-sm"
        >
          <span>
            {row.consent_name} · {String(row.created_at).slice(0, 10)} ·{" "}
            {row.status === "ready"
              ? t("vehicleReport.keptUntil", {
                  date: String(row.expires_at).slice(0, 10),
                })
              : t("vehicleReport.purged")}
          </span>
          {row.status === "ready" ? (
            <Button
              type="button"
              variant="outline"
              className="h-10"
              onClick={() => void print(row.id)}
            >
              {t("vehicleReport.print")}
            </Button>
          ) : null}
        </div>
      ))}
      {canRun ? (
        <div className="grid gap-2">
          <label className="grid gap-1 text-sm font-semibold">
            {t("vehicleReport.customer")}
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-12 border border-input bg-background px-3 font-normal"
              aria-label={t("vehicleReport.customer")}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              aria-label={t("vehicleReport.consent")}
            />
            <span>{t("vehicleReport.consent")}</span>
          </label>
          <Button
            type="button"
            className="relative h-12 overflow-hidden"
            disabled={busy || !consent || name.trim().length < 2}
            onClick={() => void run()}
          >
            {busy ? (
              <BusyDots label={t("grid.saving")} />
            ) : (
              t("vehicleReport.run")
            )}
          </Button>
        </div>
      ) : null}
      {note ? (
        <p className="text-sm" role="status">
          {note}
        </p>
      ) : null}
    </section>
  );
}
