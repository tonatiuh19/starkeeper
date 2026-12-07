import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  CarFront,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Info,
  Plug,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

type VehicleStatus = "documents" | "awaiting" | "signoff" | "history";

const statusStyles: Record<VehicleStatus, { label: string; className: string }> = {
  documents: {
    label: "Documents pending",
    className: "bg-warning-soft text-warning",
  },
  awaiting: {
    label: "Awaiting inspection",
    className: "bg-secondary text-secondary-foreground",
  },
  signoff: {
    label: "Awaiting authorized sign-off",
    className: "bg-accent text-accent-foreground",
  },
  history: {
    label: "History not retrieved",
    className: "bg-destructive/10 text-destructive",
  },
};

const sampleVehicles: {
  plate: string;
  vehicle: string;
  customer: string;
  checkedIn: string;
  status: VehicleStatus;
}[] = [
  {
    plate: "7ABC123",
    vehicle: "2016 Honda Civic",
    customer: "Dana R.",
    checkedIn: "8:42 AM",
    status: "documents",
  },
  {
    plate: "8XYZ456",
    vehicle: "2011 Ford F-150",
    customer: "Luis M.",
    checkedIn: "9:05 AM",
    status: "awaiting",
  },
  {
    plate: "5LMN789",
    vehicle: "2019 Toyota RAV4",
    customer: "Priya K.",
    checkedIn: "9:18 AM",
    status: "signoff",
  },
  {
    plate: "6QRS012",
    vehicle: "2008 Chevrolet Malibu",
    customer: "Jordan T.",
    checkedIn: "9:31 AM",
    status: "history",
  },
];

const kpis = [
  { label: "Checked in today", value: "14", icon: CarFront },
  { label: "Awaiting inspection", value: "3", icon: ClipboardCheck },
  { label: "Compliance warnings", value: "2", icon: AlertTriangle },
  { label: "Reminders scheduled", value: "6", icon: Bell },
];

const integrations = [
  {
    name: "BAR inspection history",
    detail: "Retrieval needs an authorized data connection.",
    state: "Configuration required",
    ok: false,
  },
  {
    name: "BAR rule version",
    detail: "No verified California BAR rule set is loaded.",
    state: "Not loaded",
    ok: false,
  },
  {
    name: "GoHighLevel messaging",
    detail: "Customer texts and follow-ups stay local until connected.",
    state: "Not connected",
    ok: false,
  },
  {
    name: "Payments & receipts",
    detail: "Digital receipts are generated in sandbox mode only.",
    state: "Sandbox",
    ok: true,
  },
];

export default function Dashboard() {
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-primary">
            {today}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            Station overview
          </h1>
          <p className="mt-2 max-w-2xl text-base text-muted-foreground">
            Vehicles on the floor, open compliance items, and the status of every
            connection your station depends on.
          </p>
        </div>
        <Link
          to="/intake"
          className={cn(buttonVariants({ size: "lg" }), "h-12 w-full px-6 sm:w-auto")}
        >
          <CarFront className="h-5 w-5" aria-hidden="true" />
          Check in a vehicle
        </Link>
      </div>

      <div
        role="note"
        className="mt-6 flex gap-3 rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm text-foreground"
      >
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
        <p>
          <span className="font-semibold">Sandbox data.</span> Vehicles and counts
          below are sample records for layout only. They are not verified inspection
          results or live station records.
        </p>
      </div>

      <section aria-label="Key figures" className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-muted-foreground">{kpi.label}</p>
              <kpi.icon className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
            <p className="mt-3 text-3xl font-bold tabular-nums text-foreground">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Sample value</p>
          </div>
        ))}
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <section
          aria-labelledby="queue-heading"
          className="rounded-xl border border-border bg-card shadow-sm lg:col-span-2"
        >
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <h2 id="queue-heading" className="text-lg font-semibold">
                Vehicles on the floor
              </h2>
              <p className="text-sm text-muted-foreground">Sample queue</p>
            </div>
            <Clock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          </div>

          <ul className="divide-y divide-border">
            {sampleVehicles.map((item) => {
              const status = statusStyles[item.status];
              return (
                <li
                  key={item.plate}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                      <span className="font-mono tracking-wider">{item.plate}</span>
                      <span className="text-muted-foreground">·</span>
                      <span className="font-medium">{item.vehicle}</span>
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {item.customer} · Checked in {item.checkedIn}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                      status.className,
                    )}
                  >
                    {item.status === "history" ? (
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : item.status === "signoff" ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {status.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          aria-labelledby="integrations-heading"
          className="rounded-xl border border-border bg-card shadow-sm"
        >
          <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <Plug className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 id="integrations-heading" className="text-lg font-semibold">
              Connections
            </h2>
          </div>
          <ul className="divide-y divide-border">
            {integrations.map((item) => (
              <li key={item.name} className="px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium text-foreground">{item.name}</p>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      item.ok
                        ? "bg-success-soft text-success"
                        : "bg-warning-soft text-warning",
                    )}
                  >
                    {item.state}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
