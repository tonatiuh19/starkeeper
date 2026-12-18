import { useTranslation } from "react-i18next";
import type { AutoCheckReport } from "@shared/api";
import { AUTOCHECK_FLAGS, flagTone } from "@/lib/autocheck";

type Props = { report: AutoCheckReport };

const toneClass = {
  good: "border-success bg-success-soft text-success",
  concern: "border-warning bg-warning-soft text-warning",
  unknown: "border-border bg-muted text-muted-foreground",
} as const;

const text = (value: unknown) =>
  value === null || value === undefined || value === "" ? "—" : String(value);

/** Live AutoCheck data from the report hub: score, yes/no flags, vehicle, and the full event history. */
export default function AutoCheckResultCard({ report }: Props) {
  const { t } = useTranslation();
  const data = report.data;
  const vehicle = data?.vehicle ?? {};
  const flags = report.flags ?? {};
  const score = flags.score ?? data?.score?.value ?? null;
  const low = flags.scoreRange?.low ?? data?.score?.rangeLow ?? null;
  const high = flags.scoreRange?.high ?? data?.score?.rangeHigh ?? null;
  const events = data?.events ?? [];
  const title =
    [vehicle.year, vehicle.make, vehicle.model, vehicle.trim]
      .filter(Boolean)
      .join(" ") ||
    vehicle.description ||
    data?.vin ||
    "";

  return (
    <div
      className="grid min-w-0 gap-3 border border-border bg-card p-3 text-sm"
      data-testid="autocheck-result"
    >
      {data?.noRecords ? (
        <p className="font-semibold">{t("vehicleReport.errors.noRecord")}</p>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold break-words">{title}</p>
          {vehicle.description && vehicle.description !== title ? (
            <p className="text-muted-foreground break-words">
              {vehicle.description}
            </p>
          ) : null}
          <p className="text-muted-foreground">
            {t("vehicleReport.lastOdometer")}:{" "}
            {text(vehicle.lastReportedOdometer)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase text-muted-foreground">
            {t("vehicleReport.score")}
          </p>
          <p className="text-3xl font-bold leading-none">{text(score)}</p>
          {low !== null || high !== null ? (
            <p className="text-xs text-muted-foreground">
              {t("vehicleReport.scoreRange", {
                low: text(low),
                high: text(high),
              })}
            </p>
          ) : null}
        </div>
      </div>

      <ul
        className="flex flex-wrap gap-1.5"
        aria-label={t("vehicleReport.flagsTitle")}
      >
        {AUTOCHECK_FLAGS.map(({ key, goodWhen }) => {
          const value = flags[key];
          const tone = flagTone(value, goodWhen);
          const answer =
            value === true
              ? t("vehicleReport.yes")
              : value === false
                ? t("vehicleReport.no")
                : t("vehicleReport.notShown");
          return (
            <li
              key={key}
              className={`border px-2 py-0.5 text-xs font-semibold ${toneClass[tone]}`}
            >
              {t(`vehicleReport.flags.${key}`)}: {answer}
            </li>
          );
        })}
      </ul>

      <details>
        <summary className="cursor-pointer font-semibold">
          {t("vehicleReport.history", { count: events.length })}
        </summary>
        {events.length ? (
          // w-0 + min-w-full: the wide table scrolls here instead of widening the sheet grid.
          <div className="mt-2 w-0 min-w-full overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="whitespace-nowrap p-1.5">{t("vehicleReport.eventDate")}</th>
                  <th className="whitespace-nowrap p-1.5">{t("vehicleReport.eventLocation")}</th>
                  <th className="whitespace-nowrap p-1.5">{t("vehicleReport.eventOdometer")}</th>
                  <th className="whitespace-nowrap p-1.5">{t("vehicleReport.eventSource")}</th>
                  <th className="whitespace-nowrap p-1.5">{t("vehicleReport.eventDetails")}</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event, index) => (
                  <tr key={index} className="border-b border-border align-top">
                    <td className="p-1.5 whitespace-nowrap">
                      {text(event.date)}
                    </td>
                    <td className="p-1.5">{text(event.location)}</td>
                    <td className="p-1.5 whitespace-nowrap">
                      {text(event.odometer)}
                    </td>
                    <td className="p-1.5">{text(event.source)}</td>
                    <td className="p-1.5">{text(event.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-muted-foreground">
            {t("vehicleReport.noEvents")}
          </p>
        )}
      </details>
    </div>
  );
}
