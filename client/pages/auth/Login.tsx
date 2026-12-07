import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useFormik } from "formik";
import * as Yup from "yup";
import { ArrowLeft, ShieldCheck, Lock, History, Building2 } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { clearAuthError, logout, requestOtp, verifyOtp } from "@/store/slices/authSlice";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/portal/PortalShell";

const RESEND_WAIT_SECONDS = 5 * 60;

function formatWait(total: number) {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function BusyLabel({ label }: { label: string }) {
  return (
    <>
      <span
        data-testid="button-loading"
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-1/3 bg-star motion-safe:animate-code-sweep"
      />
      <span className="relative inline-flex items-center gap-2">
        <span className="inline-flex gap-1" aria-hidden>
          {[0, 1, 2].map((step) => (
            <span
              key={step}
              className="h-1.5 w-1.5 bg-star motion-safe:animate-code-pip"
              style={{ animationDelay: `${step * 160}ms` }}
            />
          ))}
        </span>
        {label}
      </span>
    </>
  );
}

function prefersBayVideo() {
  if (typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)").matches;
}

export default function Login() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { requestingOtp, verifyingOtp, error, otpSent, user } = useAppSelector((s) => s.auth);
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [codeError, setCodeError] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [showBayVideo, setShowBayVideo] = useState(prefersBayVideo);
  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);
  const submitLock = useRef(false);

  useEffect(() => {
    if (user) navigate("/admin", { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
    const update = () => setShowBayVideo(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const emailForm = useFormik({
    initialValues: { email: "" },
    validationSchema: Yup.object({
      email: Yup.string().email(t("login.invalidEmail")).required(t("login.invalidEmail")),
    }),
    onSubmit: async (values) => {
      const result = await dispatch(requestOtp(values.email.trim().toLowerCase()));
      if (requestOtp.fulfilled.match(result)) setEmail(values.email.trim().toLowerCase());
    },
  });

  useEffect(() => {
    if (!otpSent) return;
    setResendIn(RESEND_WAIT_SECONDS);
    digitRefs.current[0]?.focus();
  }, [otpSent]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  const submitCode = async (code: string) => {
    if (submitLock.current || verifyingOtp) return;
    if (!/^\d{6}$/.test(code)) {
      setCodeError(t("login.invalidCode"));
      return;
    }
    submitLock.current = true;
    setCodeError("");
    try {
      const result = await dispatch(verifyOtp({ email, code }));
      if (verifyOtp.fulfilled.match(result)) {
        const from = (location.state as { from?: string } | null)?.from;
        navigate(from && from.startsWith("/admin") ? from : "/admin", { replace: true });
      }
    } finally {
      submitLock.current = false;
    }
  };

  const fillDigits = (raw: string, fromIndex: number, autoSubmit: boolean) => {
    const chars = raw.replace(/\D/g, "").slice(0, 6);
    if (!chars) return;
    const replaceAll = chars.length > 1;
    setDigits((current) => {
      const next = replaceAll ? ["", "", "", "", "", ""] : [...current];
      let cursor = replaceAll ? 0 : fromIndex;
      for (const char of chars) {
        if (cursor > 5) break;
        next[cursor] = char;
        cursor += 1;
      }
      const code = next.join("");
      const focusAt = Math.min(cursor, 5);
      window.setTimeout(() => {
        digitRefs.current[focusAt]?.focus();
        if (autoSubmit && /^\d{6}$/.test(code)) void submitCode(code);
      }, 0);
      return next;
    });
  };

  return (
    <div className="flex h-[100dvh] max-h-[100dvh] w-full max-w-[100vw] overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-background lg:max-w-[480px]">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-background/80 px-5 backdrop-blur-md sm:px-8">
          <Link to="/" className="text-lg font-bold tracking-tight text-foreground">
            StarKeeper
          </Link>
          <div className="flex items-center gap-2">
            <LanguageToggle tone="light" />
            <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              {t("login.back")}
            </Link>
          </div>
        </header>
        <div className="flex flex-1 flex-col justify-center px-5 py-8 sm:px-8">
          <div className="mx-auto w-full max-w-sm">
            <div className="mb-8 flex flex-col items-center text-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center bg-primary text-primary-foreground shadow-[4px_4px_0_0_hsl(var(--star))]">
                <ShieldCheck className="h-7 w-7" aria-hidden />
              </div>
              <h1 className="text-2xl font-bold text-foreground">{t("login.title")}</h1>
              <p className="mt-2 text-sm text-muted-foreground">{t("login.subtitle")}</p>
            </div>
            {error ? (
              <p className="mb-4 border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            {!otpSent ? (
              <form noValidate onSubmit={emailForm.handleSubmit} className="grid gap-4">
                <div className="field-hint-wrap grid gap-1.5">
                  <label className="grid gap-1.5 text-sm font-semibold" htmlFor="email">
                    {t("login.email")}
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      value={emailForm.values.email}
                      onChange={emailForm.handleChange}
                      onBlur={emailForm.handleBlur}
                      aria-describedby="email-hint"
                      className="h-12 border border-input bg-card px-3 text-base font-normal"
                    />
                  </label>
                  <p id="email-hint" className="field-hint">{t("hints.emailRequired")}</p>
                </div>
                {emailForm.touched.email && emailForm.errors.email ? (
                  <p className="text-sm text-destructive">{emailForm.errors.email}</p>
                ) : null}
                <Button
                  type="submit"
                  size="lg"
                  className="relative h-12 overflow-hidden disabled:opacity-100"
                  disabled={requestingOtp}
                  aria-busy={requestingOtp || undefined}
                >
                  {requestingOtp ? <BusyLabel label={t("login.sending")} /> : t("login.send")}
                </Button>
              </form>
            ) : (
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitCode(digits.join(""));
                }}
                className="grid gap-4"
              >
                <div className="grid gap-2">
                  <span className="text-sm font-semibold" id="code-label">
                    {t("login.code")}
                  </span>
                  <div className="field-hint-wrap grid grid-cols-6 gap-1.5 sm:gap-2" role="group" aria-labelledby="code-label">
                    {digits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(node) => {
                          digitRefs.current[index] = node;
                        }}
                        value={digit}
                        inputMode="numeric"
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        aria-label={t("login.digit", { n: index + 1 })}
                        maxLength={index === 0 ? 6 : 1}
                        className="h-12 min-w-0 border border-input bg-card text-center font-mono text-xl text-foreground shadow-[3px_3px_0_0_hsl(var(--star))] focus:outline-none focus:ring-2 focus:ring-ring sm:h-14 sm:text-2xl"
                        onPaste={(event) => {
                          event.preventDefault();
                          fillDigits(event.clipboardData.getData("text"), index, true);
                        }}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (!value) {
                            const next = [...digits];
                            next[index] = "";
                            setDigits(next);
                            return;
                          }
                          fillDigits(value, index, true);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Backspace" && !digits[index] && index > 0) {
                            const next = [...digits];
                            next[index - 1] = "";
                            setDigits(next);
                            digitRefs.current[index - 1]?.focus();
                          }
                          if (event.key === "ArrowLeft" && index > 0) digitRefs.current[index - 1]?.focus();
                          if (event.key === "ArrowRight" && index < 5) digitRefs.current[index + 1]?.focus();
                        }}
                      />
                    ))}
                    <p className="field-hint col-span-6">{t("hints.code")}</p>
                  </div>
                  <p className="text-xs text-muted-foreground">{t("login.spam")}</p>
                </div>
                {codeError ? <p className="text-sm text-destructive">{codeError}</p> : null}
                <Button
                  type="submit"
                  size="lg"
                  className="relative h-12 overflow-hidden disabled:opacity-100"
                  disabled={verifyingOtp}
                  aria-busy={verifyingOtp || undefined}
                >
                  {verifyingOtp ? <BusyLabel label={t("login.verifying")} /> : t("login.verify")}
                </Button>
                <button
                  type="button"
                  className="text-sm font-semibold text-primary disabled:text-muted-foreground"
                  disabled={resendIn > 0 || requestingOtp}
                  onClick={() => {
                    if (resendIn > 0) return;
                    dispatch(clearAuthError());
                    void dispatch(requestOtp(email));
                    setResendIn(RESEND_WAIT_SECONDS);
                  }}
                >
                  {resendIn > 0 ? t("login.resendIn", { time: formatWait(resendIn) }) : t("login.resend")}
                </button>
                <button
                  type="button"
                  className="text-sm text-muted-foreground"
                  onClick={() => {
                    dispatch(logout());
                    setDigits(["", "", "", "", "", ""]);
                    setCodeError("");
                    setResendIn(0);
                  }}
                >
                  {t("login.different")}
                </button>
              </form>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4 px-5 pb-6 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-primary" aria-hidden />
            {t("login.encrypted")}
          </span>
          <span>{t("login.secure")}</span>
        </div>
      </div>

      <div className="relative hidden flex-1 overflow-hidden bg-foreground text-primary-foreground lg:flex">
        {showBayVideo ? (
          <video
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden
          >
            <source src="/login-bay.mp4" type="video/mp4" />
          </video>
        ) : null}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-foreground/45 via-foreground/62 to-foreground/82" aria-hidden />
        <div className="relative z-10 flex h-full flex-col justify-between p-12">
          <span className="inline-flex w-fit items-center gap-2 border border-primary-foreground/20 px-4 py-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-star" aria-hidden />
            StarKeeper
          </span>
          <div className="max-w-lg space-y-8">
            <div className="space-y-4">
              <h2 className="text-4xl font-bold leading-tight xl:text-5xl">
                {t("login.heroTitle")}
              </h2>
              <p className="max-w-md text-base text-primary-foreground/80">{t("login.heroBody")}</p>
            </div>
            <div className="grid grid-cols-3 gap-4">
              {[
                { label: t("login.stat1"), icon: ShieldCheck },
                { label: t("login.stat2"), icon: History },
                { label: t("login.stat3"), icon: Building2 },
              ].map(({ label, icon: Icon }) => (
                <div key={label} className="border border-primary-foreground/15 bg-primary-foreground/10 px-3 py-4 text-center">
                  <Icon className="mx-auto mb-2 h-5 w-5 text-star" aria-hidden />
                  <div className="text-sm font-semibold leading-tight">{label}</div>
                </div>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-primary-foreground/50">{t("login.secure")}</p>
        </div>
      </div>
    </div>
  );
}
