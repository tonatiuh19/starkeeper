import { FormEvent, InputHTMLAttributes, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";

type IntakeValues = {
  plate: string;
  vin: string;
  year: string;
  make: string;
  model: string;
  odometer: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
};

type Errors = Partial<Record<keyof IntakeValues, string>>;

const emptyValues: IntakeValues = {
  plate: "",
  vin: "",
  year: "",
  make: "",
  model: "",
  odometer: "",
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
};

const steps = ["Vehicle", "Customer", "Review"] as const;

const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
const PLATE_PATTERN = /^[A-Z0-9]{2,8}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateStep(values: IntakeValues, step: number): Errors {
  const errors: Errors = {};

  if (step === 0) {
    if (!PLATE_PATTERN.test(values.plate.trim())) {
      errors.plate = "Enter 2–8 letters or numbers, no spaces.";
    }
    if (!VIN_PATTERN.test(values.vin.trim())) {
      errors.vin = "VIN must be 17 characters and cannot include I, O, or Q.";
    }
    const year = Number(values.year);
    const maxYear = new Date().getFullYear() + 1;
    if (!Number.isInteger(year) || year < 1975 || year > maxYear) {
      errors.year = `Enter a model year from 1975 to ${maxYear}.`;
    }
    if (!values.make.trim()) errors.make = "Enter the vehicle make.";
    if (!values.model.trim()) errors.model = "Enter the vehicle model.";
    if (values.odometer && !/^\d{1,7}$/.test(values.odometer.trim())) {
      errors.odometer = "Use digits only, without commas.";
    }
  }

  if (step === 1) {
    if (!values.firstName.trim()) errors.firstName = "Enter the first name.";
    if (!values.lastName.trim()) errors.lastName = "Enter the last name.";
    if (values.phone.replace(/\D/g, "").length < 10) {
      errors.phone = "Enter a 10-digit phone number.";
    }
    if (values.email && !EMAIL_PATTERN.test(values.email.trim())) {
      errors.email = "Enter an email like name@example.com.";
    }
  }

  return errors;
}

interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  id: keyof IntakeValues;
  label: string;
  value: string;
  error?: string;
  hint?: string;
  onValueChange: (value: string) => void;
}

function TextField({
  id,
  label,
  value,
  error,
  hint,
  onValueChange,
  className,
  ...inputProps
}: TextFieldProps) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-semibold text-foreground">
        {label}
      </label>
      <input
        {...inputProps}
        id={id}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "mt-2 h-12 w-full rounded-md border bg-card px-3.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          error ? "border-destructive" : "border-input",
        )}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export default function VehicleIntake() {
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<IntakeValues>(emptyValues);
  const [errors, setErrors] = useState<Errors>({});
  const [acknowledged, setAcknowledged] = useState(false);
  const [ackError, setAckError] = useState("");
  const [saved, setSaved] = useState(false);

  const updateField = (field: keyof IntakeValues, raw: string) => {
    const value =
      field === "plate" || field === "vin" ? raw.toUpperCase() : raw;
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const goBack = () => {
    setErrors({});
    setAckError("");
    setStep((current) => Math.max(0, current - 1));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (step < 2) {
      const stepErrors = validateStep(values, step);
      setErrors(stepErrors);
      if (Object.keys(stepErrors).length === 0) {
        setStep(step + 1);
      }
      return;
    }

    if (!acknowledged) {
      setAckError("Confirm the customer has reviewed these details.");
      return;
    }
    setSaved(true);
  };

  const startOver = () => {
    setValues(emptyValues);
    setErrors({});
    setAcknowledged(false);
    setAckError("");
    setStep(0);
    setSaved(false);
  };

  if (saved) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:py-16">
        <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-soft">
            <CheckCircle2 className="h-7 w-7 text-success" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-foreground">Intake saved to sandbox</h1>
          <p className="mx-auto mt-3 max-w-md text-muted-foreground">
            Nothing was sent to BAR, the customer, or GoHighLevel. Sandbox records are not
            stored after a page refresh until a station database is connected.
          </p>
          <dl className="mt-8 grid gap-4 rounded-xl bg-muted p-5 text-left sm:grid-cols-2">
            <SummaryItem label="Plate" value={values.plate} mono />
            <SummaryItem label="Vehicle" value={`${values.year} ${values.make} ${values.model}`} />
            <SummaryItem label="VIN" value={values.vin} mono />
            <SummaryItem label="Customer" value={`${values.firstName} ${values.lastName}`} />
          </dl>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Button size="lg" className="h-12" onClick={startOver}>
              Check in another vehicle
            </Button>
            <Link
              to="/"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12")}
            >
              Back to overview
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:py-12">
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">
        Vehicle intake
      </p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
        Check in a vehicle
      </h1>

      <ol className="mt-6 grid grid-cols-3 gap-2" aria-label="Intake progress">
        {steps.map((label, index) => {
          const complete = index < step;
          const current = index === step;
          return (
            <li
              key={label}
              aria-current={current ? "step" : undefined}
              className={cn(
                "flex flex-col gap-1.5 border-t-4 pt-3 text-sm font-semibold",
                complete || current ? "border-primary text-foreground" : "border-border text-muted-foreground",
              )}
            >
              <span className="text-xs uppercase tracking-wider">
                Step {index + 1}
              </span>
              {label}
            </li>
          );
        })}
      </ol>

      <form
        noValidate
        onSubmit={handleSubmit}
        className="mt-8 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-8"
      >
        {step === 0 && (
          <fieldset className="grid gap-6 sm:grid-cols-2">
            <legend className="sr-only">Vehicle details</legend>
            <TextField
              id="plate"
              label="License plate"
              value={values.plate}
              error={errors.plate}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="7ABC123"
              onValueChange={(value) => updateField("plate", value)}
            />
            <TextField
              id="vin"
              label="VIN"
              value={values.vin}
              error={errors.vin}
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={17}
              placeholder="17 characters"
              className="font-mono"
              onValueChange={(value) => updateField("vin", value)}
            />
            <TextField
              id="year"
              label="Model year"
              inputMode="numeric"
              value={values.year}
              error={errors.year}
              placeholder="2016"
              onValueChange={(value) => updateField("year", value)}
            />
            <TextField
              id="odometer"
              label="Odometer (optional)"
              inputMode="numeric"
              value={values.odometer}
              error={errors.odometer}
              placeholder="Miles"
              onValueChange={(value) => updateField("odometer", value)}
            />
            <TextField
              id="make"
              label="Make"
              value={values.make}
              error={errors.make}
              placeholder="Honda"
              onValueChange={(value) => updateField("make", value)}
            />
            <TextField
              id="model"
              label="Model"
              value={values.model}
              error={errors.model}
              placeholder="Civic"
              onValueChange={(value) => updateField("model", value)}
            />
          </fieldset>
        )}

        {step === 1 && (
          <fieldset className="grid gap-6 sm:grid-cols-2">
            <legend className="sr-only">Customer details</legend>
            <TextField
              id="firstName"
              label="First name"
              autoComplete="given-name"
              value={values.firstName}
              error={errors.firstName}
              onValueChange={(value) => updateField("firstName", value)}
            />
            <TextField
              id="lastName"
              label="Last name"
              autoComplete="family-name"
              value={values.lastName}
              error={errors.lastName}
              onValueChange={(value) => updateField("lastName", value)}
            />
            <TextField
              id="phone"
              label="Mobile phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={values.phone}
              error={errors.phone}
              placeholder="(555) 123-4567"
              onValueChange={(value) => updateField("phone", value)}
            />
            <TextField
              id="email"
              label="Email (optional)"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={values.email}
              error={errors.email}
              hint="Used for receipts and reminders once messaging is connected."
              onValueChange={(value) => updateField("email", value)}
            />
          </fieldset>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <dl className="grid gap-4 rounded-xl bg-muted p-5 sm:grid-cols-2">
              <SummaryItem label="Plate" value={values.plate} mono />
              <SummaryItem label="VIN" value={values.vin} mono />
              <SummaryItem label="Vehicle" value={`${values.year} ${values.make} ${values.model}`} />
              <SummaryItem
                label="Odometer"
                value={values.odometer ? `${values.odometer} mi` : "Not recorded"}
              />
              <SummaryItem label="Customer" value={`${values.firstName} ${values.lastName}`} />
              <SummaryItem label="Phone" value={values.phone} />
              {values.email && <SummaryItem label="Email" value={values.email} />}
            </dl>

            <div className="flex gap-3 rounded-lg border border-border bg-background p-4 text-sm text-muted-foreground">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <p>
                This intake does not start an inspection or submit anything to BAR. Official
                results are only finalized through an authorized workflow.
              </p>
            </div>

            <div>
              <label className="flex cursor-pointer items-start gap-3 text-base text-foreground">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  aria-invalid={ackError ? true : undefined}
                  aria-describedby={ackError ? "ack-error" : undefined}
                  onChange={(event) => {
                    setAcknowledged(event.target.checked);
                    if (event.target.checked) setAckError("");
                  }}
                  className="mt-1 h-5 w-5 shrink-0 rounded border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span>The customer has reviewed and confirmed these details are correct.</span>
              </label>
              {ackError && (
                <p id="ack-error" className="mt-2 text-sm font-medium text-destructive">
                  {ackError}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:justify-between">
          {step > 0 ? (
            <Button type="button" variant="outline" size="lg" className="h-12" onClick={goBack}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
          ) : (
            <Link
              to="/"
              className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-12")}
            >
              Cancel
            </Link>
          )}
          <Button type="submit" size="lg" className="h-12 min-w-40">
            {step < 2 ? "Continue" : "Save intake"}
            {step < 2 && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </div>
      </form>
    </div>
  );
}

function SummaryItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </dt>
      <dd className={cn("mt-1 font-medium text-foreground", mono && "font-mono tracking-wide")}>
        {value || "—"}
      </dd>
    </div>
  );
}
