import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormik } from "formik";
import * as Yup from "yup";
import { PageFrame } from "@/components/portal/PortalShell";
import { Button } from "@/components/ui/button";
import { BusyDots, PanelCover } from "@/components/ui/busy";
import WarnDialog from "@/components/ui/warn-dialog";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearCheckIn,
  fetchSettings,
  fetchStarShops,
  lookupVin,
  recordNoSale,
  submitCheckIn,
  uploadVisitPhoto,
} from "@/store/slices/stationSlice";

const empty = {
  plate: "",
  vin: "",
  modelYear: "",
  make: "",
  model: "",
  bodyType: "",
  odometer: "",
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
  stationRequirement: "",
  dueOn: "",
  amountDue: "",
  renewalId: "",
  starDestinationTenantId: "",
};

const steps = ["vehicle", "history", "photos"] as const;

export default function CheckIn() {
  return (
    <div className="min-w-0">
      <CheckInWizard />
    </div>
  );
}

function CheckInWizard() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const {
    checkInLoading,
    checkInResult,
    error,
    starShops,
    settings,
    openVisitId,
  } = useAppSelector((s) => s.station);
  const nonStar = settings?.tenant?.shop_type === "non_star";
  // Safety inspection wording: no BAR Smog Check history step, only title history.
  const safetyMode = settings?.tenant?.service_mode === "safety";
  const [step, setStep] = useState(0);
  const [lookup, setLookup] = useState<{
    summary: string;
    starRequired: boolean;
    configured: boolean;
  } | null>(null);
  const [titleLookup, setTitleLookup] = useState<{
    summary: string;
    configured: boolean;
  } | null>(null);
  const [pageTests, setPageTests] = useState<
    Array<{ result: "" | "pass" | "fail"; testDate: string }>
  >([{ result: "", testDate: "" }]);
  const [starOnPage, setStarOnPage] = useState("");
  const [refereeOnPage, setRefereeOnPage] = useState("no");
  const [photos, setPhotos] = useState<{ plate?: string; car?: string }>({});
  const [warnNoSale, setWarnNoSale] = useState(false);
  const [closing, setClosing] = useState(false);
  const [noSale, setNoSale] = useState<{
    reason: string;
    note: string;
    returnOn?: string;
  } | null>(null);
  const [localError, setLocalError] = useState("");
  const [looking, setLooking] = useState(false);

  useEffect(() => {
    void dispatch(fetchStarShops());
    void dispatch(fetchSettings());
  }, [dispatch]);

  const form = useFormik({
    initialValues: empty,
    validationSchema: Yup.object({
      plate: Yup.string()
        .trim()
        .matches(/^[A-Za-z0-9]{2,8}$/, t("checkIn.plateInvalid"))
        .required(t("checkIn.plateInvalid")),
      vin: Yup.string()
        .trim()
        .matches(/^[A-HJ-NPR-Za-hj-npr-z0-9]{17}$/, t("checkIn.vinInvalid"))
        .required(t("checkIn.vinInvalid")),
      modelYear: Yup.number()
        .integer()
        .min(1975)
        .max(new Date().getFullYear() + 1)
        .required(t("checkIn.required")),
      make: Yup.string().trim().required(t("checkIn.required")),
      model: Yup.string().trim().required(t("checkIn.required")),
      firstName: Yup.string().trim().required(t("checkIn.required")),
      lastName: Yup.string().trim().required(t("checkIn.required")),
      phone: Yup.string()
        .trim()
        .min(7, t("checkIn.required"))
        .required(t("checkIn.required")),
      email: Yup.string()
        .trim()
        .transform((value) => (value === "" ? undefined : value))
        .email(t("checkIn.emailInvalid"))
        .optional(),
    }),
    onSubmit: async (values) => {
      const amount = values.amountDue
        ? Math.round(Number(values.amountDue) * 100)
        : undefined;
      const result = await dispatch(
        submitCheckIn({
          plate: values.plate.toUpperCase(),
          vin: values.vin.toUpperCase(),
          modelYear: Number(values.modelYear),
          make: values.make,
          model: values.model,
          bodyType: values.bodyType || undefined,
          odometer: values.odometer ? Number(values.odometer) : undefined,
          firstName: values.firstName,
          lastName: values.lastName,
          phone: values.phone,
          email: values.email || "",
          stationRequirement: values.stationRequirement || undefined,
          dueOn: values.dueOn || undefined,
          amountDueCents: amount,
          renewalId: values.renewalId || undefined,
          starDestinationTenantId: values.starDestinationTenantId
            ? Number(values.starDestinationTenantId)
            : undefined,
          customerTold: true,
        }),
      );
      if (!submitCheckIn.fulfilled.match(result)) return;
      const visitId = result.payload.visitId;
      for (const kind of ["plate", "car"] as const) {
        const dataUrl = photos[kind];
        if (!dataUrl) continue;
        await dispatch(uploadVisitPhoto({ visitId, kind, dataUrl }));
      }
    },
  });

  if (checkInResult) {
    const guidance = checkInResult.guidance;
    return (
      <div className="mx-auto min-w-0 max-w-xl border border-border bg-card p-6">
        <h1 className="text-2xl font-bold">{t("checkIn.saved")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("checkIn.lead")}
        </p>
        <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t("estimator.rate")}</dt>
            <dd className="font-semibold">
              {guidance.failRatePct == null
                ? t("estimator.notSubject")
                : `${guidance.failRatePct}%`}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("estimator.risk")}</dt>
            <dd className="font-semibold">
              {guidance.riskLevel ? t(`risk.${guidance.riskLevel}`) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              {t("checkIn.counterRisk")}
            </dt>
            <dd className="font-semibold">
              {t(
                `checkIn.risk.${checkInResult.drive?.counterRisk || "medium"}`,
              )}
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-sm text-muted-foreground">{guidance.note}</p>
        {guidance.subject ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {t("estimator.exemptNote")}
          </p>
        ) : null}
        <Button
          className="mt-6"
          onClick={() => {
            dispatch(clearCheckIn());
            form.resetForm();
            setStep(0);
            setLookup(null);
            setTitleLookup(null);
            setPhotos({});
          }}
        >
          {t("checkIn.another")}
        </Button>
      </div>
    );
  }

  const field = (
    name: keyof typeof empty,
    label: string,
    extra?: Record<string, string>,
    hint?: string,
  ) => (
    <div className="field-hint-wrap grid min-w-0 gap-1">
      <label
        className="grid min-w-0 gap-1 text-sm font-semibold"
        htmlFor={name}
      >
        {label}
        <input
          id={name}
          name={name}
          value={form.values[name]}
          onChange={form.handleChange}
          onBlur={form.handleBlur}
          aria-describedby={hint ? `${name}-hint` : undefined}
          className="h-12 border border-input bg-background px-3 font-normal"
          {...extra}
        />
        {form.touched[name] && form.errors[name] ? (
          <span className="font-normal text-destructive">
            {form.errors[name]}
          </span>
        ) : null}
      </label>
      {hint ? (
        <p id={`${name}-hint`} className="field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );

  const readPhoto = (kind: "plate" | "car", file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () =>
      setPhotos((current) => ({
        ...current,
        [kind]: String(reader.result || ""),
      }));
    reader.readAsDataURL(file);
  };

  return (
    <div className="min-w-0">
      <PageFrame title={t("checkIn.title")} lead={t("checkIn.lead")} />
      <ol className="mb-4 flex min-w-0 flex-wrap gap-2 text-xs font-semibold uppercase tracking-wide">
        {steps.map((name, index) => (
          <li
            key={name}
            className={
              index === step
                ? "bg-primary px-2 py-1 text-primary-foreground"
                : "bg-muted px-2 py-1 text-muted-foreground"
            }
          >
            {index + 1}. {t(`checkIn.steps.${name}`)}
          </li>
        ))}
      </ol>
      <form
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setLocalError("");
          if (step === 0) {
            const errors = await form.validateForm();
            form.setTouched({
              plate: true,
              vin: true,
              modelYear: true,
              make: true,
              model: true,
              firstName: true,
              lastName: true,
              phone: true,
            });
            if (Object.keys(errors).length) return;
            setLooking(true);
            const vin = form.values.vin.toUpperCase();
            const [looked, titled] = await Promise.all([
              safetyMode
                ? Promise.resolve(null)
                : dispatch(lookupVin({ provider: "bar", vin })),
              dispatch(lookupVin({ provider: "vinaudit", vin })),
            ]);
            setLooking(false);
            if (looked && lookupVin.fulfilled.match(looked)) {
              setLookup({
                summary: looked.payload.summary,
                starRequired: Boolean(looked.payload.program?.starRequired),
                configured: looked.payload.configured,
              });
            }
            if (lookupVin.fulfilled.match(titled)) {
              setTitleLookup({
                summary: titled.payload.summary,
                configured: titled.payload.configured,
              });
            } else {
              setTitleLookup(null);
            }
            setStep(1);
            return;
          }
          if (step === 1) {
            if (
              nonStar &&
              (form.values.stationRequirement === "star" ||
                lookup?.starRequired) &&
              !form.values.starDestinationTenantId
            ) {
              setLocalError(t("checkIn.chooseStar"));
              return;
            }
            setStep(2);
            return;
          }
          await form.submitForm();
        }}
        className="relative grid max-w-3xl gap-4 border border-border bg-card p-4 sm:p-6"
      >
        {step === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <p className="sm:col-span-2 text-sm text-muted-foreground">
              {t("checkIn.vehicleHelp")}
            </p>
            {field(
              "plate",
              t("fields.plate"),
              { maxLength: "8" },
              t("hints.plate"),
            )}
            {field("vin", t("fields.vin"), { maxLength: "17" }, t("hints.vin"))}
            {field(
              "modelYear",
              t("fields.year"),
              { inputMode: "numeric" },
              t("hints.year"),
            )}
            {field(
              "odometer",
              t("fields.odometer"),
              { inputMode: "numeric" },
              t("hints.odometer"),
            )}
            {field("make", t("fields.make"))}
            {field("model", t("fields.model"))}
            {field("bodyType", t("fields.body"))}
            {field("firstName", t("fields.firstName"))}
            {field("lastName", t("fields.lastName"))}
            {field(
              "phone",
              t("fields.phone"),
              { maxLength: "32" },
              t("hints.phone"),
            )}
            {field("email", t("fields.email"), undefined, t("hints.email"))}
            <label className="grid gap-1 text-sm font-semibold">
              {t("fields.requirement")}
              <select
                name="stationRequirement"
                value={form.values.stationRequirement}
                onChange={form.handleChange}
                className="h-12 border border-input bg-background px-2 font-normal"
              >
                <option value="">{t("checkIn.unknownNotice")}</option>
                <option value="smog">{t("status.smog")}</option>
                <option value="star">{t("status.star")}</option>
              </select>
            </label>
            {field("dueOn", t("fields.due"), { type: "date" })}
            {field(
              "amountDue",
              t("fields.amountDue"),
              { inputMode: "decimal" },
              t("hints.amount"),
            )}
            {field("renewalId", t("fields.renewalId"))}
          </div>
        ) : null}
        {step === 1 ? (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              {t("checkIn.historyHelp")}
            </p>
            {safetyMode ? null : (
              <p className="border border-border bg-background p-3 text-sm">
                {lookup?.summary || t("checkIn.lookupPending")}
              </p>
            )}
            <div className="grid gap-1 border border-border bg-background p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("checkIn.titleHistory")}
              </p>
              <p className="text-sm">
                {titleLookup?.summary || t("checkIn.titlePending")}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("checkIn.titleGuidance")}
              </p>
            </div>
            {!safetyMode && lookup && !lookup.configured ? (
              <div className="grid min-w-0 gap-3 border border-border bg-background p-3">
                <p className="text-sm text-muted-foreground">
                  {t("checkIn.publicBar")}
                </p>
                <a
                  href="https://www.bar.ca.gov/inspection"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-12 items-center justify-center border border-border bg-card px-3 text-sm font-semibold"
                >
                  {t("checkIn.openBarPage")}
                </a>
                <label className="grid gap-1 text-sm font-semibold">
                  {t("checkIn.starOnPage")}
                  <select
                    value={starOnPage}
                    onChange={(event) => setStarOnPage(event.target.value)}
                    className="h-12 border border-input bg-card px-2 font-normal"
                  >
                    <option value="">{t("checkIn.pageChoose")}</option>
                    <option value="yes">{t("checkIn.pageYes")}</option>
                    <option value="no">{t("checkIn.pageNo")}</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  {t("checkIn.refereeOnPage")}
                  <select
                    value={refereeOnPage}
                    onChange={(event) => setRefereeOnPage(event.target.value)}
                    className="h-12 border border-input bg-card px-2 font-normal"
                  >
                    <option value="no">{t("checkIn.pageNo")}</option>
                    <option value="yes">{t("checkIn.pageYes")}</option>
                  </select>
                </label>
                {pageTests.map((row, index) => (
                  <div
                    key={index}
                    className="grid min-w-0 gap-3 sm:grid-cols-2"
                  >
                    <label className="grid gap-1 text-sm font-semibold">
                      {t("checkIn.pageResult")}
                      <select
                        value={row.result}
                        onChange={(event) =>
                          setPageTests((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index
                                ? {
                                    ...item,
                                    result: event.target.value as
                                      "" | "pass" | "fail",
                                  }
                                : item,
                            ),
                          )
                        }
                        className="h-12 border border-input bg-card px-2 font-normal"
                      >
                        <option value="">{t("checkIn.pageChoose")}</option>
                        <option value="pass">{t("checkIn.pagePass")}</option>
                        <option value="fail">{t("checkIn.pageFail")}</option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm font-semibold">
                      {t("checkIn.pageDate")}
                      <input
                        type="date"
                        value={row.testDate}
                        onChange={(event) =>
                          setPageTests((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, testDate: event.target.value }
                                : item,
                            ),
                          )
                        }
                        className="h-12 border border-input bg-card px-2 font-normal"
                      />
                    </label>
                  </div>
                ))}
                {pageTests.length < 4 ? (
                  <button
                    type="button"
                    className="h-12 border border-border bg-card px-3 text-sm font-semibold"
                    onClick={() =>
                      setPageTests((current) => [
                        ...current,
                        { result: "", testDate: "" },
                      ])
                    }
                  >
                    {t("checkIn.addResult")}
                  </button>
                ) : null}
                <Button
                  type="button"
                  disabled={checkInLoading}
                  onClick={async () => {
                    if (starOnPage !== "yes" && starOnPage !== "no") {
                      setLocalError(t("checkIn.starOnPage"));
                      return;
                    }
                    setLocalError("");
                    const tests = pageTests
                      .filter(
                        (row) => row.result === "pass" || row.result === "fail",
                      )
                      .map((row) => ({
                        result: row.result as "pass" | "fail",
                        testDate: row.testDate || undefined,
                      }));
                    const looked = await dispatch(
                      lookupVin({
                        provider: "bar",
                        vin: form.values.vin.toUpperCase(),
                        manual: {
                          starRequired: starOnPage === "yes",
                          refereeDirected: refereeOnPage === "yes",
                          tests,
                        },
                      }),
                    );
                    if (!lookupVin.fulfilled.match(looked)) {
                      setLocalError(
                        String(looked.payload || t("checkIn.lookupPending")),
                      );
                      return;
                    }
                    setLookup({
                      summary: looked.payload.summary,
                      starRequired: Boolean(
                        looked.payload.program?.starRequired,
                      ),
                      configured: looked.payload.configured,
                    });
                  }}
                >
                  {t("checkIn.savePage")}
                </Button>
              </div>
            ) : null}
            {nonStar &&
            (lookup?.starRequired ||
              form.values.stationRequirement === "star") ? (
              <label className="grid gap-1 text-sm font-semibold">
                {t("checkIn.driveTo")}
                <select
                  name="starDestinationTenantId"
                  value={form.values.starDestinationTenantId}
                  onChange={form.handleChange}
                  className="h-12 border border-input bg-background px-2 font-normal"
                >
                  <option value="">{t("checkIn.chooseStar")}</option>
                  {starShops.map((shop) => (
                    <option key={shop.id} value={shop.id}>
                      {shop.name}
                      {shop.ard_number ? ` · ${shop.ard_number}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {t("estimator.exemptNote")}
            </p>
          </div>
        ) : null}
        {step === 2 ? (
          <div className="grid gap-4">
            <p className="text-sm text-muted-foreground">
              {t("checkIn.photoHelp")}
            </p>
            <label className="grid gap-1 text-sm font-semibold">
              {t("checkIn.photoPlate")}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(event) =>
                  readPhoto("plate", event.target.files?.[0])
                }
              />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              {t("checkIn.photoCar")}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(event) => readPhoto("car", event.target.files?.[0])}
              />
            </label>
          </div>
        ) : null}
        <PanelCover
          show={checkInLoading || closing || looking}
          label={t("grid.saving")}
        />
        {localError || error ? (
          <p className="text-sm text-destructive">{localError || error}</p>
        ) : null}
        {openVisitId ? (
          <div className="grid gap-2 border border-destructive/40 bg-destructive/10 p-3">
            <p className="text-sm">{t("checkIn.openVisit")}</p>
            <label className="grid gap-1 text-sm font-semibold">
              {t("checkIn.noSaleReason")}
              <select
                name="noSaleReason"
                className="h-11 border border-input bg-background px-2 font-normal"
                defaultValue="price"
              >
                {[
                  "price",
                  "left",
                  "not_ready",
                  "return_later",
                  "other_shop",
                  "sent_to_star",
                  "other",
                ].map((reason) => (
                  <option key={reason} value={reason}>
                    {t(`checkIn.noSale.${reason}`)}
                  </option>
                ))}
              </select>
            </label>
            <div className="field-hint-wrap grid gap-1">
              <label
                className="grid gap-1 text-sm font-semibold"
                htmlFor="no-sale-note"
              >
                {t("checkIn.noSaleNote")}
                <textarea
                  id="no-sale-note"
                  name="noSaleNote"
                  minLength={12}
                  required
                  placeholder={t("checkIn.noSaleNote")}
                  aria-describedby="no-sale-note-hint"
                  className="min-h-20 border border-input bg-background px-3 py-2 text-sm font-normal"
                />
              </label>
              <p id="no-sale-note-hint" className="field-hint">
                {t("hints.note")}
              </p>
            </div>
            <input
              name="noSaleReturn"
              type="date"
              aria-label={t("checkIn.returnOn")}
              className="h-11 border border-input bg-background px-2"
            />
            <Button
              type="button"
              variant="outline"
              className="h-12"
              onClick={() => {
                const formEl = document.querySelector("form");
                const data = new FormData(formEl || undefined);
                const note = String(data.get("noSaleNote") || "").trim();
                const reason = String(data.get("noSaleReason") || "price");
                const returnOn = String(data.get("noSaleReturn") || "");
                if (note.length < 12) {
                  setLocalError(t("checkIn.noSaleNote"));
                  return;
                }
                if (reason === "return_later" && !returnOn) {
                  setLocalError(t("checkIn.returnOn"));
                  return;
                }
                setLocalError("");
                setNoSale({
                  reason,
                  note,
                  returnOn: returnOn || undefined,
                });
                setWarnNoSale(true);
              }}
            >
              {t("checkIn.closeOpen")}
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {step > 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep((current) => current - 1)}
            >
              {t("checkIn.back")}
            </Button>
          ) : null}
          <Button
            type="submit"
            className="relative h-12 overflow-hidden"
            disabled={checkInLoading || closing || looking}
          >
            {looking || (step >= 2 && checkInLoading) ? (
              <BusyDots label={t("grid.saving")} />
            ) : step < 2 ? (
              t("pin.continue")
            ) : (
              t("checkIn.save")
            )}
          </Button>
        </div>
      </form>
      <WarnDialog
        open={warnNoSale}
        title={t("warn.noSaleTitle")}
        body={t("warn.noSaleBody")}
        busy={closing}
        onCancel={() => {
          if (!closing) setWarnNoSale(false);
        }}
        onConfirm={() => {
          if (!noSale || !openVisitId) return;
          setClosing(true);
          void dispatch(recordNoSale({ visitId: openVisitId, ...noSale })).then(
            (result) => {
              setClosing(false);
              if (recordNoSale.fulfilled.match(result)) {
                setWarnNoSale(false);
                dispatch(clearCheckIn());
              }
            },
          );
        }}
      />
    </div>
  );
}
