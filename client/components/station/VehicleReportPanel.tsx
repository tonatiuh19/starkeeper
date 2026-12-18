import { useEffect, useRef, useState } from "react";
import type { AutoCheckReport } from "@shared/api";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BusyDots } from "@/components/ui/busy";
import { useAppDispatch } from "@/store/hooks";
import {
  createVehicleReport,
  fetchVehicleReport,
  fetchVehicleReportHtml,
  fetchVehicleReports,
  type VehicleReportRow,
} from "@/store/slices/stationSlice";
import { etaMinutes, hubErrorGroup } from "@/lib/autocheck";
import AutoCheckResultCard from "./AutoCheckResultCard";

type Props = { visitId: number; customerName: string; canRun: boolean };

/** AutoCheck on a visit: the customer asks, staff confirm, StarKeeper sends the VIN only and prints the report.
 * Live reports come from the report hub in 1-4 minutes: the row shows pending with an ETA and polls until ready. */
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
  const [openId, setOpenId] = useState<number | null>(null);
  const [details, setDetails] = useState<
    Record<number, AutoCheckReport | null>
  >({});
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const pendingIds = rows
    .filter((row) => row.status === "pending")
    .map((row) => row.id);
  const pendingKey = pendingIds.join(",");

  // Each check holds up to 20 s on the server, then we pause briefly and ask again.
  useEffect(() => {
    if (!pendingKey) return;
    let stop = false;
    const poll = async () => {
      while (!stop && alive.current) {
        for (const id of pendingKey.split(",").map(Number)) {
          if (stop) return;
          const result = await dispatch(fetchVehicleReport({ id, wait: 20 }));
          if (stop || !alive.current) return;
          if (fetchVehicleReport.fulfilled.match(result)) {
            const { report, data } = result.payload;
            setRows((current) =>
              current.map((row) =>
                row.id === id ? { ...row, ...report } : row,
              ),
            );
            if (report.status === "ready") {
              setDetails((current) => ({ ...current, [id]: data }));
              setOpenId(id);
              setNote(t("vehicleReport.readyLive"));
            }
            if (report.status !== "pending") return;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 5_000));
      }
    };
    void poll();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey]);

  const toggle = async (id: number) => {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (details[id] !== undefined) return;
    const result = await dispatch(fetchVehicleReport({ id }));
    if (fetchVehicleReport.fulfilled.match(result))
      setDetails((current) => ({ ...current, [id]: result.payload.data }));
    else setNote(String(result.payload || t("vehicleReport.failed")));
  };

  const statusLine = (row: VehicleReportRow) => {
    if (row.status === "ready")
      return t("vehicleReport.keptUntil", {
        date: String(row.expires_at).slice(0, 10),
      });
    if (row.status === "pending") {
      if (hubErrorGroup(row.error_code) === "waiting")
        return t("vehicleReport.errors.waiting");
      const minutes = etaMinutes(row.eta_seconds);
      return minutes
        ? t("vehicleReport.pendingEta", { count: minutes })
        : t("vehicleReport.pending");
    }
    if (row.status === "failed")
      return t(`vehicleReport.errors.${hubErrorGroup(row.error_code)}`);
    return t("vehicleReport.purged");
  };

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
      const created = result.payload;
      if (created.mode === "sandbox") {
        setNote(t("vehicleReport.ready"));
        await load();
        await print(created.id);
        return;
      }
      setNote(
        created.status === "failed"
          ? t(`vehicleReport.errors.${hubErrorGroup(created.errorCode)}`)
          : created.status === "ready"
            ? t("vehicleReport.readyLive")
            : t("vehicleReport.started"),
      );
      await load();
      if (created.status === "ready") await toggle(created.id);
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
        <div key={row.id} className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border border-border p-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              {row.status === "pending" ? (
                <Loader2
                  className="h-4 w-4 shrink-0 motion-safe:animate-spin"
                  aria-hidden
                />
              ) : null}
              <span
                className="min-w-0 break-words"
                role={row.status === "pending" ? "status" : undefined}
              >
                {row.consent_name} · {String(row.created_at).slice(0, 10)} ·{" "}
                {statusLine(row)}
              </span>
            </span>
            {row.status === "ready" ? (
              <span className="flex gap-2">
                {row.mode === "live" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    aria-expanded={openId === row.id}
                    onClick={() => void toggle(row.id)}
                  >
                    {openId === row.id
                      ? t("vehicleReport.hide")
                      : t("vehicleReport.view")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  onClick={() => void print(row.id)}
                >
                  {t("vehicleReport.print")}
                </Button>
              </span>
            ) : null}
          </div>
          {openId === row.id && details[row.id] ? (
            <AutoCheckResultCard report={details[row.id] as AutoCheckReport} />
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
            ) : mode === "live" ? (
              t("vehicleReport.runLive")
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
