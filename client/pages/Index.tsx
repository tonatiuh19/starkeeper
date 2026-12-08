import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  Bell,
  Building2,
  CarFront,
  CheckCircle2,
  ClipboardCheck,
  FileBarChart,
  History,
  Lock,
  Receipt,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** VITE_PUBLIC_SERVICE_MODE=safety: vehicle safety inspection wording on the public site (temporary, AutoCheck approval). */
const PUBLIC_SAFETY = import.meta.env.VITE_PUBLIC_SERVICE_MODE === "safety";
import { buttonVariants } from "@/components/ui/button";

const services = [
  {
    title: "Faster check-in",
    body: "Guided vehicle intake at the counter, with plate, VIN, and year checks that catch mistakes before the car reaches the bay.",
    icon: CarFront,
  },
  {
    title: "Customer records",
    body: "Contact details, vehicles, and visit history stay together, so repeat customers never repeat the paperwork.",
    icon: Users,
  },
  {
    title: "Inspection history",
    body: "Review each vehicle's history from authorized sources, with gaps flagged rather than filled in by guesswork.",
    icon: History,
  },
  {
    title: "Compliance guidance",
    body: "Warnings and missing information are surfaced against versioned rules, with recommendations kept apart from official results.",
    icon: ClipboardCheck,
  },
  {
    title: "Digital receipts",
    body: "Issue receipts customers can keep, and keep a clean record of every transaction for the counter and the books.",
    icon: Receipt,
  },
  {
    title: "Automatic reminders",
    body: "Follow up on recurring inspections and open items automatically, with exceptions surfaced for your team.",
    icon: Bell,
  },
  {
    title: "Clear reporting",
    body: "See volume, open items, and performance for one station or a whole group from a single view.",
    icon: FileBarChart,
  },
  {
    title: "Multi-location control",
    body: "Run several stations on one platform, each kept in its own boundary, with roles managed per location.",
    icon: Building2,
  },
];

const pillars = [
  {
    title: "Built for compliance",
    body: "StarKeeper never invents a regulatory threshold or inspection outcome. Rules are versioned, attributed, and easy to review.",
    icon: ShieldCheck,
  },
  {
    title: "Built for people",
    body: "Technicians and counter staff get a workflow that is fast on a busy Monday and easy to learn in an afternoon.",
    icon: Smartphone,
  },
  {
    title: "Built to be trusted",
    body: "Every important action records who acted, when, and which data and rule version applied. Nothing finalizes without an authorized person.",
    icon: Lock,
  },
];

const audiences = [
  {
    title: "Station owners",
    body: "See the whole operation at a glance, with the numbers and open items that matter most.",
  },
  {
    title: "Counter teams",
    body: "Check vehicles in, confirm customer details, and hand over receipts without re-typing.",
  },
  {
    title: "Technicians",
    body: "Work at the counter with the vehicle's history and the checks you need in front of you.",
  },
  {
    title: "Multi-location operators",
    body: "Standardize workflows across stations while keeping each location's data separate.",
  },
];

const trustPoints = [
  "Human oversight on every official result",
  "Full audit trail for every important action",
  "Clear labels on live, sample, and manual data",
  "Separate workspaces for each workshop",
];

const heroTrust = [
  { label: "Human oversight", icon: ShieldCheck },
  { label: "Full audit trail", icon: History },
  { label: "Multi-workshop", icon: Building2 },
];

const previewRows = [
  { title: "2016 Honda Civic", detail: "Checked in at the counter", status: "Checked in", icon: CarFront, tone: "info" },
  { title: "Compliance review", detail: "Missing VIN flagged for the team", status: "Needs review", icon: ClipboardCheck, tone: "warn" },
  { title: "Receipt prepared", detail: "Awaiting authorized sign-off", status: "Ready", icon: Receipt, tone: "ok" },
] as const;

const stagger = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={cn(
        "transition-[opacity,transform] duration-700 ease-out motion-reduce:translate-y-0 motion-reduce:opacity-100",
        visible ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0",
        className,
      )}
    >
      {children}
    </div>
  );
}

export default function Index() {
  return (
    <div className="bg-background">
      <section className="relative isolate overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            backgroundImage: "radial-gradient(hsl(21 42% 32% / 0.1) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
            maskImage: "radial-gradient(ellipse 80% 70% at 50% 0%, black 35%, transparent 80%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-32 -z-10 h-[32rem] w-[32rem] animate-float rounded-full bg-star/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 -left-24 -z-10 h-[28rem] w-[28rem] animate-float-slow rounded-full bg-primary/10 blur-3xl"
        />

        <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:px-8 lg:pb-28 lg:pt-28">
          <div>
            <h1
              className="animate-fade-up text-balance font-display text-4xl font-extrabold leading-[1.04] tracking-tight text-foreground sm:text-5xl lg:text-[4.25rem]"
              style={stagger(120)}
            >
              Run your {PUBLIC_SAFETY ? "inspection station" : "smog station"} with{" "}
              <span className="animate-gradient-shift bg-[length:200%_200%] bg-gradient-to-r from-primary via-[hsl(26_55%_48%)] to-star bg-clip-text text-transparent">
                less friction
              </span>{" "}
              and full confidence.
            </h1>

            <p
              className="mt-6 max-w-xl animate-fade-up text-lg leading-relaxed text-muted-foreground"
              style={stagger(240)}
            >
              Check-in, customer records, inspection history, compliance guidance, receipts, and reminders,
              unified in one secure platform. Your team moves faster, and every decision stays accountable.
            </p>

            <div className="mt-9 flex animate-fade-up flex-col gap-3 sm:flex-row" style={stagger(360)}>
              <a
                href="#demo"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "group h-14 px-7 text-base transition-transform duration-300",
                )}
              >
                Request a demo
                <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
              </a>
              <a
                href="#services"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-14 border-foreground/25 bg-card/70 px-7 text-base backdrop-blur transition-transform duration-300",
                )}
              >
                Explore the platform
              </a>
            </div>

            <ul className="mt-10 flex flex-wrap gap-3">
              {heroTrust.map((item, index) => (
                <li
                  key={item.label}
                  className="flex animate-fade-up items-center gap-2 rounded-none border border-border border-l-2 border-l-primary bg-card px-3 py-2 text-xs font-semibold uppercase tracking-wide text-foreground transition-all duration-300 hover:-translate-y-0.5 hover:border-primary"
                  style={stagger(480 + index * 90)}
                >
                  <item.icon className="h-4 w-4 text-primary" aria-hidden="true" />
                  {item.label}
                </li>
              ))}
            </ul>
          </div>

          <HeroPreview />
        </div>
      </section>

      <section id="why" aria-labelledby="why-heading" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.2fr] lg:gap-20">
          <Reveal>
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Why StarKeeper</p>
            <h2 id="why-heading" className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
              Built to run the station, not just record it.
            </h2>
            <p className="mt-5 leading-relaxed text-muted-foreground">
              {PUBLIC_SAFETY ? "Inspection stations" : "Smog stations"} juggle regulated work, busy counters, and customers who want a fast answer.
              StarKeeper gives your team one trustworthy system for all of it, so operations stay
              organized and every decision can be explained later.
            </p>
          </Reveal>
          <div className="grid gap-5 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            {pillars.map((item, index) => (
              <Reveal key={item.title} delay={index * 120} className="h-full">
                <div className="group h-full rounded-none border border-border bg-card p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary hover:shadow-[6px_6px_0_0_hsl(var(--star))]">
                  <div className="flex h-11 w-11 items-center justify-center rounded-none border border-primary/25 bg-accent transition-transform duration-300 group-hover:scale-110">
                    <item.icon className="h-5 w-5 text-accent-foreground" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-lg font-bold">{item.title}</h3>
                  <p className="mt-2 leading-relaxed text-muted-foreground">{item.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="services" aria-labelledby="services-heading" className="scroll-mt-20 border-y border-border bg-muted/50">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <Reveal className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">The platform</p>
            <h2 id="services-heading" className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
              Everything your counter and bay need, in one place.
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
              Eight connected capabilities cover a vehicle's full visit, from check-in to follow-up.
            </p>
          </Reveal>

          <div className="mt-12 grid gap-px overflow-hidden rounded-none border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {services.map((service, index) => (
              <Reveal key={service.title} delay={(index % 4) * 80} className="h-full">
                <div className="group flex h-full flex-col bg-card p-7 transition-colors duration-300 hover:bg-accent/40 sm:p-8">
                  <span className="flex h-11 w-11 items-center justify-center rounded-none border border-primary/25 bg-accent transition-transform duration-300 group-hover:scale-110">
                    <service.icon className="h-5 w-5 text-accent-foreground" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-lg font-bold">{service.title}</h3>
                  <p className="mt-2 leading-relaxed text-muted-foreground">{service.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="audience" aria-labelledby="audience-heading" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary">Who it is for</p>
          <h2 id="audience-heading" className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
            One platform, every role at the station.
          </h2>
        </Reveal>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {audiences.map((item, index) => (
            <Reveal key={item.title} delay={index * 100} className="h-full">
              <div className="h-full rounded-none border border-border bg-card p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary hover:shadow-[6px_6px_0_0_hsl(var(--star))]">
                <h3 className="text-lg font-bold">{item.title}</h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{item.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="trust" aria-labelledby="trust-heading" className="scroll-mt-20 px-4 pb-16 sm:px-6 sm:pb-24 lg:px-8">
        <Reveal>
          <div className="mx-auto grid max-w-7xl gap-10 rounded-none border border-border bg-card p-6 shadow-sm sm:p-10 lg:grid-cols-[1fr_1fr] lg:gap-14 lg:p-14">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-primary">Trust and transparency</p>
              <h2 id="trust-heading" className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
                Clear about what is live and what is not.
              </h2>
              <p className="mt-4 leading-relaxed text-muted-foreground">
                StarKeeper labels every integration and sample record honestly. Estimated, cached, or
                manually entered data is never presented as verified live data.
              </p>
            </div>
            <ul className="grid content-center gap-4">
              {trustPoints.map((point) => (
                <li
                  key={point}
                  className="flex items-center gap-3 rounded-none border border-border border-l-2 border-l-primary bg-background p-4 transition-all duration-300 hover:translate-x-1 hover:border-primary"
                >
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                  <span className="font-medium">{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </section>

      <DemoRequest />
    </div>
  );
}

function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-md animate-fade-up lg:max-w-none" style={stagger(300)}>
      <div className="animate-float">
        <div className="rounded-none border border-border bg-card shadow-2xl shadow-primary/10">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <div className="flex items-center gap-2" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-border" />
              <span className="h-2.5 w-2.5 rounded-full bg-border" />
              <span className="h-2.5 w-2.5 rounded-full bg-border" />
            </div>
            <span className="rounded-none border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Sample data
            </span>
          </div>

          <div className="p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <p className="font-display text-lg font-bold">Today at the station</p>
              <span className="flex items-center gap-2 text-xs font-semibold text-success">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-success opacity-60 motion-safe:animate-ping" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
                </span>
                Live view
              </span>
            </div>

            <ul className="mt-5 space-y-3">
              {previewRows.map((row, index) => (
                <li
                  key={row.title}
                  className="flex animate-fade-up items-center gap-4 rounded-none border border-border bg-background p-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-primary hover:shadow-[4px_4px_0_0_hsl(var(--star))]"
                  style={stagger(500 + index * 150)}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-none border border-primary/25 bg-accent">
                    <row.icon className="h-5 w-5 text-accent-foreground" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{row.title}</p>
                    <p className="truncate text-sm text-muted-foreground">{row.detail}</p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-none border border-transparent px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
                      row.tone === "ok" && "bg-success-soft text-success",
                      row.tone === "warn" && "bg-warning-soft text-warning",
                      row.tone === "info" && "bg-muted text-foreground",
                    )}
                  >
                    {row.status}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-6 animate-fade-up" style={stagger(950)}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Intake checklist</span>
                <span className="text-muted-foreground">4 of 5 complete</span>
              </div>
              <div className="mt-2.5 h-2 overflow-hidden rounded-none bg-muted">
                <div
                  className="h-full w-4/5 origin-left animate-grow-x rounded-none bg-gradient-to-r from-primary to-star"
                  style={stagger(950)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 -left-3 hidden animate-float-slow items-center gap-3 rounded-none border border-border border-l-4 border-l-success bg-card px-4 py-3 shadow-xl sm:flex">
        <span className="flex h-9 w-9 items-center justify-center rounded-none bg-success-soft">
          <Lock className="h-4 w-4 text-success" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-semibold">Audit trail on</p>
          <p className="text-xs text-muted-foreground">Every action recorded</p>
        </div>
      </div>
    </div>
  );
}

type DemoForm = { name: string; station: string; email: string; phone: string; bays: string };
type DemoErrors = Partial<Record<keyof DemoForm, string>>;

const emptyDemo: DemoForm = { name: "", station: "", email: "", phone: "", bays: "" };

function validateDemo(values: DemoForm): DemoErrors {
  const errors: DemoErrors = {};
  if (!values.name.trim()) errors.name = "Enter your name.";
  if (!values.station.trim()) errors.station = "Enter your station name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errors.email = "Enter a valid work email.";
  if (values.phone.trim() && !/^\d{10}$/.test(values.phone.replace(/\D/g, ""))) {
    errors.phone = "Enter a 10-digit phone number.";
  }
  return errors;
}

function DemoRequest() {
  const [values, setValues] = useState<DemoForm>(emptyDemo);
  const [errors, setErrors] = useState<DemoErrors>({});
  const [submittedName, setSubmittedName] = useState<string | null>(null);

  const update = (field: keyof DemoForm) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setValues((current) => ({ ...current, [field]: event.target.value }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validateDemo(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      setSubmittedName(values.name.trim());
    }
  };

  const inputClass =
    "h-12 w-full rounded-none border border-input bg-card px-4 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive";

  return (
    <section id="demo" aria-labelledby="demo-heading" className="scroll-mt-20 px-4 pb-16 sm:px-6 sm:pb-24 lg:px-8">
      <Reveal>
        <div className="relative isolate mx-auto grid max-w-7xl gap-10 overflow-hidden rounded-none border border-border bg-card px-6 py-12 shadow-xl shadow-primary/5 sm:px-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14 lg:px-14 lg:py-16">
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10"
            style={{
              backgroundImage:
                "radial-gradient(50% 80% at 0% 0%, hsl(30 60% 92% / 0.9), transparent 70%), radial-gradient(40% 60% at 100% 100%, hsl(26 50% 90% / 0.7), transparent 70%)",
            }}
          />
          <div>
            <span className="flex h-12 w-12 items-center justify-center rounded-none bg-primary text-primary-foreground shadow-[4px_4px_0_0_hsl(var(--star))]">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 id="demo-heading" className="mt-5 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              See StarKeeper running at a station like yours.
            </h2>
            <p className="mt-4 max-w-md leading-relaxed text-muted-foreground">
              Tell us a little about your station and we will walk you through check-in, records, receipts,
              and reminders, tailored to how you work.
            </p>
          </div>

          {submittedName ? (
            <div role="status" className="animate-fade-up rounded-none border border-border bg-background p-8">
              <CheckCircle2 className="h-8 w-8 text-success" aria-hidden="true" />
              <p className="mt-4 font-display text-xl font-bold">Thanks, {submittedName}.</p>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                Your request is ready for our team. Sending demo requests is not connected yet, so nothing has
                been delivered from this page.
              </p>
              <button
                type="button"
                onClick={() => {
                  setValues(emptyDemo);
                  setErrors({});
                  setSubmittedName(null);
                }}
                className="mt-6 text-sm font-semibold text-primary underline-offset-4 hover:underline"
              >
                Submit another request
              </button>
            </div>
          ) : (
            <form
              noValidate
              onSubmit={handleSubmit}
              className="grid gap-5 rounded-none border border-border bg-background p-6 shadow-sm sm:p-8"
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Your name" error={errors.name} htmlFor="demo-name" required>
                  <input
                    id="demo-name"
                    name="name"
                    autoComplete="name"
                    value={values.name}
                    onChange={update("name")}
                    aria-invalid={Boolean(errors.name)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Station name" error={errors.station} htmlFor="demo-station" required>
                  <input
                    id="demo-station"
                    name="station"
                    autoComplete="organization"
                    value={values.station}
                    onChange={update("station")}
                    aria-invalid={Boolean(errors.station)}
                    className={inputClass}
                  />
                </Field>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Work email" error={errors.email} htmlFor="demo-email" required>
                  <input
                    id="demo-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={values.email}
                    onChange={update("email")}
                    aria-invalid={Boolean(errors.email)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Phone (optional)" error={errors.phone} htmlFor="demo-phone">
                  <input
                    id="demo-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    value={values.phone}
                    onChange={update("phone")}
                    aria-invalid={Boolean(errors.phone)}
                    className={inputClass}
                  />
                </Field>
              </div>
              <Field label="Number of service bays (optional)" htmlFor="demo-bays">
                <select
                  id="demo-bays"
                  name="bays"
                  value={values.bays}
                  onChange={update("bays")}
                  className={inputClass}
                >
                  <option value="">Select</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3-4">3 to 4</option>
                  <option value="5+">5 or more</option>
                </select>
              </Field>
              <button
                type="submit"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "group h-14 w-full text-base transition-transform duration-300",
                )}
              >
                Request a demo
                <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
              </button>
            </form>
          )}
        </div>
      </Reveal>
    </section>
  );
}

function Field({
  label,
  htmlFor,
  error,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-foreground">
        {label}
        {required && <span className="text-primary"> *</span>}
      </label>
      {children}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
