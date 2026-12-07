import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";

type Props = {
  name?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
};

export function PinField({ name = "pin", value, onChange, placeholder, required }: Props) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(true);
  return (
    <div className="field-hint-wrap grid min-w-0">
      <div className="flex min-w-0 gap-2">
        <input
          name={name}
          value={value}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
          type={shown ? "text" : "password"}
          inputMode="numeric"
          autoComplete="off"
          required={required}
          placeholder={placeholder}
          aria-describedby={`${name}-hint`}
          className="h-12 min-w-0 flex-1 border border-input bg-background px-3 tracking-[0.3em]"
        />
        <button
          type="button"
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center border border-border bg-card shadow-[3px_3px_0_0_hsl(var(--star))]"
          aria-label={shown ? t("pin.hide") : t("pin.show")}
          onClick={() => setShown((open) => !open)}
        >
          {shown ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
        </button>
      </div>
      <p id={`${name}-hint`} className="field-hint">
        <span className="field-hint-marks" aria-hidden>
          {Array.from({ length: 6 }, (_, index) => (
            <i key={index} className={index < value.length ? "is-on" : index < 4 ? "is-min" : ""} />
          ))}
        </span>
        {t("hints.pin")}
      </p>
    </div>
  );
}
