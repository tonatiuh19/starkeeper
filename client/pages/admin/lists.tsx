import { useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { DataGridColumn } from "@/components/ui/data-grid";
import { Button } from "@/components/ui/button";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { createRecord, decideReceipt, updateVisit } from "@/store/slices/recordsSlice";
import { pinStorage } from "@/lib/api";
import { requestTabletLock } from "@/components/station/TabletLock";
import { effectiveRole } from "@/lib/tabletRole";
import { fetchSettings, setStaffPin } from "@/store/slices/stationSlice";
import ResourcePage from "./ResourcePage";
import { BusyDots, PanelCover } from "@/components/ui/busy";
import { PinField } from "@/components/ui/pin-field";
import WarnDialog from "@/components/ui/warn-dialog";
import VehicleReportPanel from "@/components/station/VehicleReportPanel";

type Row = Record<string, unknown>;

function text(row: Row, key: string) {
  const value = row[key];
  return value == null || value === "" ? "—" : String(value);
}

function day(value: unknown) {
  return String(value ?? "").match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
}

type Actor = { platformRole?: string | null; role?: string | null } | null;

function usePinRole() {
  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  return pin?.role || null;
}

function canFloor(user: Actor, pinRole: string | null) {
  if (!pinRole && user?.platformRole === "platform_owner") return true;
  const role = effectiveRole(user, pinRole);
  return ["owner", "manager", "technician", "counter"].includes(role || "");
}

function canAdmin(user: Actor, pinRole: string | null) {
  if (!pinRole && user?.platformRole === "platform_owner") return true;
  const role = effectiveRole(user, pinRole);
  return role === "owner" || role === "manager";
}

export function VehiclesPage() {
  const { t } = useTranslation();
  const columns: DataGridColumn<Row>[] = [
    { key: "plate", label: t("fields.plate"), sortable: true, sticky: true },
    {
      key: "modelYear",
      label: t("fields.vehicle"),
      sortable: true,
      render: (row) => `${text(row, "model_year")} ${text(row, "make")} ${text(row, "model")}`,
    },
    { key: "vin", label: t("fields.vin") },
    {
      key: "name",
      label: t("fields.customer"),
      render: (row) => `${text(row, "first_name")} ${text(row, "last_name")}`.trim(),
    },
  ];
  return (
    <ResourcePage
      resource="vehicles"
      titleKey="pages.vehicles"
      defaultSort="createdAt"
      columns={columns}
      card={(row) => `${text(row, "plate")} · ${text(row, "model_year")} ${text(row, "make")}`}
    />
  );
}

export function CustomersPage() {
  const { t } = useTranslation();
  const user = useAppSelector((state) => state.auth.user);
  const pinRole = usePinRole();
  const columns: DataGridColumn<Row>[] = [
    {
      key: "name",
      label: t("fields.name"),
      sortable: true,
      render: (row) => `${text(row, "first_name")} ${text(row, "last_name")}`,
    },
    { key: "phone", label: t("fields.phone"), sortable: true },
    { key: "email", label: t("fields.email") },
  ];
  return (
    <ResourcePage
      resource="customers"
      titleKey="pages.customers"
      defaultSort="createdAt"
      columns={columns}
      card={(row) => `${text(row, "first_name")} ${text(row, "last_name")}`}
      canEdit={canFloor(user, pinRole)}
      fields={[
        { name: "firstName", labelKey: "fields.firstName" },
        { name: "lastName", labelKey: "fields.lastName" },
        { name: "phone", labelKey: "fields.phone", hintKey: "hints.phone" },
        { name: "email", labelKey: "fields.email", hintKey: "hints.email" },
      ]}
      edit={{
        fields: [
          { name: "firstName", labelKey: "fields.firstName" },
          { name: "lastName", labelKey: "fields.lastName" },
          { name: "phone", labelKey: "fields.phone", hintKey: "hints.phone" },
          { name: "email", labelKey: "fields.email", hintKey: "hints.email" },
        ],
        values: (row) => ({
          firstName: text(row, "first_name") === "—" ? "" : text(row, "first_name"),
          lastName: text(row, "last_name") === "—" ? "" : text(row, "last_name"),
          phone: text(row, "phone") === "—" ? "" : text(row, "phone"),
          email: text(row, "email") === "—" ? "" : text(row, "email"),
        }),
        payload: (values) => values,
      }}
    />
  );
}

export function InspectionsPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const openRowId = Number((location.state as { visitId?: number } | null)?.visitId || 0) || undefined;
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  const saving = useAppSelector((state) => state.records.saving);
  const [reload, setReload] = useState(0);
  const [failFor, setFailFor] = useState<number | null>(null);
  const safetyMode = useAppSelector((state) => state.station.settings?.tenant?.service_mode === "safety");
  const reasons = safetyMode ? ["brakes", "lamps", "tires", "steering", "other"] : ["emissions", "visual", "functional", "obd", "other"];
  const [failReason, setFailReason] = useState("");
  const [retestAt, setRetestAt] = useState("");
  const [retestNotes, setRetestNotes] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payDiscount, setPayDiscount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payReport, setPayReport] = useState("");
  const [noticeDue, setNoticeDue] = useState("");
  const [noticeAmount, setNoticeAmount] = useState("");
  const [noticeKind, setNoticeKind] = useState("smog");
  const [floorNote, setFloorNote] = useState("");
  const [warn, setWarn] = useState<{ kind: "fail" | "abort" | "sign"; id: number } | null>(null);
  const role = effectiveRole(user, pin?.role || null);
  const platform = !pin?.role && user?.platformRole === "platform_owner";
  const canSignOff = platform || role === "owner" || role === "manager" || role === "technician" || role === "counter";
  const canRecord = canSignOff;

  const act = async (id: number, body: { result?: string; status?: string; failReason?: string; retestAt?: string; retestNotes?: string }) => {
    const result = await dispatch(updateVisit({ id, ...body }));
    if (updateVisit.fulfilled.match(result)) {
      setReload((value) => value + 1);
      setWarn(null);
      return true;
    }
    if (String(result.payload || "").toLowerCase().includes("pin")) requestTabletLock();
    return false;
  };

  const noteResult = (result: { payload?: unknown }, saved: string) => {
    if (String(result.payload || "").toLowerCase().includes("pin")) requestTabletLock();
    setFloorNote(saved);
  };

  const actions = (row: Row) => {
    const status = String(row.status);
    const result = String(row.inspection_result || "pending");
    const closed = status === "complete" || status === "cancelled";
    const id = Number(row.id);
    return (
      <div className="flex flex-wrap gap-2">
        {canRecord && !closed && result === "pending" ? (
          <>
            <Button type="button" className="relative h-12 overflow-hidden" disabled={saving} onClick={() => void act(id, { result: "pass" })}>
              {saving ? <BusyDots label={t("grid.saving")} /> : t("inspection.pass")}
            </Button>
            <Button type="button" className="h-12" variant="outline" disabled={saving} onClick={() => setFailFor(id)}>
              {t("inspection.fail")}
            </Button>
            {failFor === id ? (
              <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                <select value={reasons.includes(failReason) ? failReason : reasons[0]} onChange={(event) => setFailReason(event.target.value)} className="h-10 border border-input bg-background px-2 text-sm">
                  {reasons.map((reason) => (
                    <option key={reason} value={reason}>
                      {t(`inspection.reasons.${reason}`)}
                    </option>
                  ))}
                </select>
                <input type="datetime-local" value={retestAt} onChange={(event) => setRetestAt(event.target.value)} className="h-10 border border-input bg-background px-2 text-sm" />
                <input value={retestNotes} onChange={(event) => setRetestNotes(event.target.value)} placeholder={t("inspection.retestNotes")} className="h-10 border border-input bg-background px-2 text-sm sm:col-span-2" />
                <Button
                  type="button"
                  className="h-12"
                  disabled={saving || !retestAt}
                  onClick={() => setWarn({ kind: "fail", id })}
                >
                  {t("inspection.saveFail")}
                </Button>
              </div>
            ) : null}
            <Button type="button" className="h-12" variant="outline" disabled={saving} onClick={() => setWarn({ kind: "abort", id })}>
              {t("inspection.abort")}
            </Button>
          </>
        ) : null}
        {canSignOff && !closed && result !== "pending" ? (
          <Button type="button" className="h-12" disabled={saving} onClick={() => setWarn({ kind: "sign", id })}>
            {t("inspection.signOff")}
          </Button>
        ) : null}
      </div>
    );
  };

  const columns: DataGridColumn<Row>[] = [
    { key: "plate", label: t("fields.plate"), sortable: true },
    {
      key: "checkedInAt",
      label: t("fields.checkedIn"),
      sortable: true,
      render: (row) => text(row, "checked_in_at"),
    },
    {
      key: "status",
      label: t("fields.status"),
      sortable: true,
      render: (row) => t(`status.${String(row.status)}`, { defaultValue: text(row, "status") }),
    },
    {
      key: "result",
      label: t("fields.result"),
      render: (row) => t(`status.${String(row.inspection_result || "pending")}`),
    },
    {
      key: "customer",
      label: t("fields.customer"),
      render: (row) => `${text(row, "first_name")} ${text(row, "last_name")}`.trim(),
    },
  ];
  const confirmWarn = () => {
    if (!warn) return;
    if (warn.kind === "fail") {
      void act(warn.id, { result: "fail", failReason: reasons.includes(failReason) ? failReason : reasons[0], retestAt, retestNotes });
      return;
    }
    if (warn.kind === "abort") {
      void act(warn.id, { result: "aborted" });
      return;
    }
    void act(warn.id, { status: "complete" });
  };

  return (
    <>
    <ResourcePage
      resource="visits"
      titleKey="pages.inspections"
      leadKey="inspection.lead"
      defaultSort="checkedInAt"
      statuses={[
        { value: "checked_in", labelKey: "status.checked_in" },
        { value: "awaiting_signoff", labelKey: "status.awaiting_signoff" },
        { value: "complete", labelKey: "status.complete" },
        { value: "cancelled", labelKey: "status.cancelled" },
      ]}
      columns={columns}
      reloadToken={reload}
      card={(row) =>
        `${text(row, "plate")} · ${t(`status.${String(row.status)}`, { defaultValue: text(row, "status") })}`
      }
      renderCard={(row) => (
        <p className="text-sm font-semibold">
          {text(row, "plate")} · {t(`status.${String(row.inspection_result || "pending")}`)}
        </p>
      )}
      openRowId={openRowId}
      sheetExtra={(row) => (
        <div className="grid gap-3 border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">{t("inspection.notOfficial")}</p>
          {actions(row)}
          <VehicleReportPanel
            visitId={Number(row.id)}
            customerName={`${text(row, "first_name")} ${text(row, "last_name")}`.trim()}
            canRun={canRecord}
          />
          {canRecord ? (
            <form
              className="grid gap-2 border-t border-border pt-3"
              onSubmit={async (event) => {
                event.preventDefault();
                const amountCents = Math.round(Number(payAmount || 0) * 100);
                const discountCents = Math.round(Number(payDiscount || 0) * 100);
                const reportCents = Math.round(Number(payReport || 0) * 100);
                const result = await dispatch(
                  createRecord({
                    resource: "receipts",
                    payload: discountCents > 0 || reportCents > 0
                      ? {
                          visitId: Number(row.id),
                          paymentMethod: payMethod,
                          status: "issued",
                          memo: safetyMode ? "Safety inspection" : "Smog",
                          lines: [
                            { kind: "smog", description: safetyMode ? "Safety inspection" : "Smog", amountCents },
                            ...(reportCents > 0
                              ? [{ kind: "vehicle_report", description: t("vehicleReport.line"), amountCents: reportCents }]
                              : []),
                            ...(discountCents > 0
                              ? [{ kind: "discount", description: "Discount", amountCents: -discountCents }]
                              : []),
                          ],
                        }
                      : {
                          visitId: Number(row.id),
                          amountCents,
                          status: "issued",
                          paymentMethod: payMethod,
                          memo: safetyMode ? "Safety inspection" : "Smog",
                        },
                  }),
                );
                if (createRecord.fulfilled.match(result)) {
                  const approval = (result.payload as { approval?: string }).approval;
                  setFloorNote(approval === "pending" ? t("inspection.pendingPay") : t("inspection.paid"));
                  setPayAmount("");
                  setPayDiscount("");
                  setPayReport("");
                } else noteResult(result, t("inspection.payFailed"));
              }}
            >
              <h3 className="text-sm font-bold">{t("inspection.takePayment")}</h3>
              <label className="field-hint-wrap grid gap-1">
                <input
                  inputMode="decimal"
                  value={payAmount}
                  onChange={(event) => setPayAmount(event.target.value)}
                  placeholder={t("inspection.amount")}
                  aria-label={t("inspection.amount")}
                  className="h-12 border border-input bg-background px-3"
                />
                <p className="field-hint">{t("hints.amount")}</p>
              </label>
              <label className="field-hint-wrap grid gap-1">
                <input
                  inputMode="decimal"
                  value={payDiscount}
                  onChange={(event) => setPayDiscount(event.target.value)}
                  placeholder={t("inspection.discount")}
                  aria-label={t("inspection.discount")}
                  className="h-12 border border-input bg-background px-3"
                />
                <p className="field-hint">{t("hints.discount")}</p>
              </label>
              <input
                inputMode="decimal"
                value={payReport}
                onChange={(event) => setPayReport(event.target.value)}
                placeholder={t("vehicleReport.amount")}
                aria-label={t("vehicleReport.amount")}
                className="h-12 border border-input bg-background px-3"
              />
              <select value={payMethod} onChange={(event) => setPayMethod(event.target.value)} className="h-12 border border-input bg-background px-2">
                <option value="cash">{t("inspection.cash")}</option>
                <option value="card">{t("inspection.card")}</option>
              </select>
              <Button type="submit" className="relative h-12 overflow-hidden" disabled={saving || Number(payAmount) <= 0 || Number(payDiscount || 0) > Number(payAmount)}>
                {saving ? <BusyDots label={t("grid.saving")} /> : t("inspection.takePayment")}
              </Button>
            </form>
          ) : null}
          {canRecord ? (
            <form
              className="grid gap-2 border-t border-border pt-3"
              onSubmit={async (event) => {
                event.preventDefault();
                const result = await dispatch(
                  createRecord({
                    resource: "renewals",
                    payload: {
                      plate: String(row.plate || ""),
                      vin: String(row.vin || ""),
                      stationRequirement: noticeKind,
                      dueOn: noticeDue,
                      amountCents: Math.round(Number(noticeAmount || 0) * 100),
                    },
                  }),
                );
                if (createRecord.fulfilled.match(result)) setFloorNote(t("inspection.noticeSaved"));
                else noteResult(result, t("inspection.payFailed"));
              }}
            >
              <h3 className="text-sm font-bold">{t("inspection.notice")}</h3>
              <select value={noticeKind} onChange={(event) => setNoticeKind(event.target.value)} className="h-12 border border-input bg-background px-2">
                <option value="smog">{t("status.smog")}</option>
                <option value="star">{t("status.star")}</option>
              </select>
              <input type="date" value={noticeDue} onChange={(event) => setNoticeDue(event.target.value)} className="h-12 border border-input bg-background px-2" />
              <input
                inputMode="decimal"
                value={noticeAmount}
                onChange={(event) => setNoticeAmount(event.target.value)}
                placeholder={t("fields.amountDue")}
                className="h-12 border border-input bg-background px-3"
              />
              <Button type="submit" variant="outline" className="relative h-12 overflow-hidden" disabled={saving || !noticeDue}>
                {saving ? <BusyDots label={t("grid.saving")} /> : t("inspection.saveNotice")}
              </Button>
            </form>
          ) : null}
          {floorNote ? <p className="text-sm text-muted-foreground">{floorNote}</p> : null}
        </div>
      )}
    />
    <WarnDialog
      open={Boolean(warn)}
      title={t(`warn.${warn?.kind === "fail" ? "failTitle" : warn?.kind === "sign" ? "signTitle" : "abortTitle"}`)}
      body={t(`warn.${warn?.kind === "fail" ? "failBody" : warn?.kind === "sign" ? "signBody" : "abortBody"}`)}
      busy={saving}
      onCancel={() => { if (!saving) setWarn(null); }}
      onConfirm={confirmWarn}
    />
    </>
  );
}

export function HistoryPage() {
  const { t } = useTranslation();
  const user = useAppSelector((state) => state.auth.user);
  const pinRole = usePinRole();
  const columns: DataGridColumn<Row>[] = [
    { key: "plate", label: t("fields.plate"), sortable: true },
    { key: "testedAt", label: t("fields.tested"), sortable: true, render: (row) => text(row, "tested_at") },
    { key: "result", label: t("fields.result") },
    { key: "source", label: t("fields.source"), render: (row) => t(`status.${String(row.source)}`, { defaultValue: text(row, "source") }) },
    { key: "station", label: t("fields.station"), render: (row) => text(row, "station_name") },
  ];
  return (
    <ResourcePage
      resource="history"
      titleKey="pages.history"
      defaultSort="createdAt"
      columns={columns}
      card={(row) => `${text(row, "plate")} · ${text(row, "result")}`}
      fields={[
        { name: "plate", labelKey: "fields.plate", hintKey: "hints.plateLoose" },
        { name: "testedAt", labelKey: "fields.tested", type: "date" },
        { name: "result", labelKey: "fields.result" },
        { name: "stationName", labelKey: "fields.station" },
        {
          name: "source",
          labelKey: "fields.source",
          type: "select",
          options: [
            { value: "manual", labelKey: "status.manual" },
            { value: "bar", labelKey: "status.bar" },
            { value: "imported", labelKey: "status.imported" },
          ],
        },
      ]}
      canEdit={canFloor(user, pinRole)}
    />
  );
}

function DiscountDecision({ id, onDone }: { id: number; onDone: () => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const send = async (decision: "approved" | "rejected") => {
    if (reason.trim().length < 3) return;
    setBusy(true);
    const result = await dispatch(decideReceipt({ id, decision, reason: reason.trim() }));
    setBusy(false);
    if (decideReceipt.fulfilled.match(result)) {
      setNote(t("receipts.saved"));
      onDone();
      return;
    }
    setNote(String(result.payload || t("inspection.payFailed")));
  };
  return (
    <div className="grid gap-2 border-t border-border pt-4">
      <h3 className="text-sm font-bold">{t("receipts.waiting")}</h3>
      <label className="field-hint-wrap grid gap-1">
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t("receipts.reason")}
          aria-label={t("receipts.reason")}
          className="h-12 border border-input bg-background px-3"
        />
        <p className="field-hint">{t("hints.reason")}</p>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="relative h-12 overflow-hidden" disabled={busy || reason.trim().length < 3} onClick={() => void send("approved")}>
          {busy ? <BusyDots label={t("grid.saving")} /> : t("receipts.approve")}
        </Button>
        <Button type="button" variant="outline" className="h-12" disabled={busy || reason.trim().length < 3} onClick={() => void send("rejected")}>
          {t("receipts.reject")}
        </Button>
      </div>
      {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
    </div>
  );
}

export function ReceiptsPage() {
  const { t } = useTranslation();
  const user = useAppSelector((state) => state.auth.user);
  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  const role = effectiveRole(user, pin?.role || null);
  const canDecide = (!pin?.role && user?.platformRole === "platform_owner") || role === "owner" || role === "manager";
  const [reload, setReload] = useState(0);
  const columns: DataGridColumn<Row>[] = [
    {
      key: "amount",
      label: t("fields.amount"),
      sortable: true,
      render: (row) => `$${(Number(row.amount_cents || 0) / 100).toFixed(2)}`,
    },
    { key: "status", label: t("fields.status"), sortable: true, render: (row) => t(`status.${String(row.status)}`) },
    { key: "memo", label: t("fields.memo") },
    {
      key: "approval",
      label: t("receipts.waiting"),
      render: (row) => (row.approval_status === "pending" ? t("receipts.waiting") : "—"),
    },
    { key: "createdAt", label: t("fields.when"), sortable: true, render: (row) => text(row, "created_at") },
  ];
  return (
    <ResourcePage
      resource="receipts"
      titleKey="pages.receipts"
      reloadToken={reload}
      defaultSort="createdAt"
      columns={columns}
      card={(row) => `$${(Number(row.amount_cents || 0) / 100).toFixed(2)} · ${t(`status.${String(row.status)}`)}`}
      fields={[
        { name: "amountDollars", labelKey: "money.dollars", type: "number" },
        { name: "memo", labelKey: "fields.memo" },
        {
          name: "status",
          labelKey: "fields.status",
          type: "select",
          options: [
            { value: "draft", labelKey: "status.draft" },
            { value: "issued", labelKey: "status.issued" },
          ],
        },
      ]}
      toPayload={(values) => ({
        amountCents: Math.round(Number(values.amountDollars || 0) * 100),
        memo: values.memo,
        status: values.status || "draft",
      })}
      canEdit={canFloor(user, pin?.role || null)}
      edit={{
        fields: [
          { name: "amountDollars", labelKey: "money.dollars", type: "number" },
          { name: "memo", labelKey: "fields.memo" },
        ],
        values: (row) => ({
          amountDollars: (Number(row.amount_cents || 0) / 100).toFixed(2),
          memo: text(row, "memo") === "—" ? "" : text(row, "memo"),
        }),
        payload: (values) => ({
          amountCents: Math.round(Number(values.amountDollars || 0) * 100),
          memo: values.memo,
        }),
        locked: (row) => row.status !== "draft" || row.approval_status === "pending",
      }}
      sheetExtra={
        canDecide
          ? (row) => (row.approval_status === "pending" ? <DiscountDecision id={Number(row.id)} onDone={() => setReload((value) => value + 1)} /> : null)
          : undefined
      }
    />
  );
}

export function RemindersPage() {
  const { t } = useTranslation();
  const user = useAppSelector((state) => state.auth.user);
  const pinRole = usePinRole();
  const columns: DataGridColumn<Row>[] = [
    { key: "kind", label: t("fields.kind"), sortable: true, render: (row) => t(`status.${String(row.kind)}`) },
    { key: "dueOn", label: t("fields.due"), sortable: true, render: (row) => text(row, "due_on") },
    { key: "plate", label: t("fields.plate") },
    { key: "status", label: t("fields.status"), sortable: true, render: (row) => t(`status.${String(row.status)}`) },
  ];
  return (
    <ResourcePage
      resource="reminders"
      titleKey="pages.reminders"
      defaultSort="dueOn"
      columns={columns}
      card={(row) => `${t(`status.${String(row.kind)}`)} · ${text(row, "due_on")}`}
      fields={[
        {
          name: "kind",
          labelKey: "fields.kind",
          type: "select",
          options: [
            { value: "smog_due", labelKey: "status.smog_due" },
            { value: "registration_renewal", labelKey: "status.registration_renewal" },
            { value: "follow_up", labelKey: "status.follow_up" },
          ],
        },
        { name: "dueOn", labelKey: "fields.due", type: "date" },
        { name: "plate", labelKey: "fields.plate", hintKey: "hints.plateOptional" },
        { name: "notes", labelKey: "fields.notes" },
      ]}
      canEdit={canFloor(user, pinRole)}
      edit={{
        fields: [{ name: "dueOn", labelKey: "fields.due", type: "date" }],
        values: (row) => ({ dueOn: day(row.due_on) }),
        payload: (values) => ({ dueOn: values.dueOn }),
        locked: (row) => row.status !== "scheduled",
      }}
    />
  );
}

export function RenewalsPage() {
  const { t } = useTranslation();
  const user = useAppSelector((state) => state.auth.user);
  const pinRole = usePinRole();
  const columns: DataGridColumn<Row>[] = [
    { key: "plate", label: t("fields.plate"), sortable: true },
    { key: "vin", label: t("fields.vin") },
    {
      key: "station",
      label: t("fields.requirement"),
      render: (row) => t(`status.${String(row.station_requirement)}`),
    },
    { key: "dueOn", label: t("fields.due"), sortable: true, render: (row) => text(row, "due_on") },
    {
      key: "amount",
      label: t("fields.amountDue"),
      sortable: true,
      render: (row) => `$${(Number(row.amount_due_cents || 0) / 100).toFixed(2)}`,
    },
  ];
  return (
    <ResourcePage
      resource="renewals"
      titleKey="pages.renewals"
      leadKey="renewals.lead"
      defaultSort="dueOn"
      columns={columns}
      card={(row) =>
        `${text(row, "plate")} · ${t(`status.${String(row.station_requirement)}`)} · $${(Number(row.amount_due_cents || 0) / 100).toFixed(2)}`
      }
      fields={[
        { name: "plate", labelKey: "fields.plate", hintKey: "hints.plate" },
        { name: "vin", labelKey: "fields.vin", hintKey: "hints.vin" },
        {
          name: "stationRequirement",
          labelKey: "fields.requirement",
          type: "select",
          options: [
            { value: "star", labelKey: "status.star" },
            { value: "smog", labelKey: "status.smog" },
          ],
        },
        { name: "dueOn", labelKey: "fields.due", type: "date" },
        { name: "amountDollars", labelKey: "fields.amountDue", type: "number" },
        { name: "notes", labelKey: "fields.notes" },
      ]}
      toPayload={(values) => ({
        plate: values.plate,
        vin: values.vin,
        stationRequirement: values.stationRequirement || "star",
        dueOn: values.dueOn,
        amountCents: Math.round(Number(values.amountDollars || 0) * 100),
        notes: values.notes,
      })}
      canEdit={canFloor(user, pinRole)}
    />
  );
}

export function LocationsPage() {
  const { t } = useTranslation();
  const user = useAppSelector((state) => state.auth.user);
  const pinRole = usePinRole();
  const columns: DataGridColumn<Row>[] = [
    { key: "name", label: t("fields.name"), sortable: true },
    { key: "code", label: t("fields.code"), sortable: true },
    { key: "city", label: t("fields.city") },
    { key: "star", label: t("fields.star"), render: (row) => (row.star_station ? t("status.active") : "—") },
  ];
  return (
    <ResourcePage
      resource="locations"
      titleKey="pages.locations"
      defaultSort="name"
      columns={columns}
      card={(row) => `${text(row, "name")} · ${text(row, "code")}`}
      fields={[
        { name: "name", labelKey: "fields.name" },
        { name: "code", labelKey: "fields.code" },
        { name: "city", labelKey: "fields.city" },
      ]}
      canEdit={canAdmin(user, pinRole)}
      edit={{
        fields: [
          { name: "name", labelKey: "fields.name" },
          { name: "code", labelKey: "fields.code" },
          { name: "city", labelKey: "fields.city" },
        ],
        values: (row) => ({
          name: text(row, "name") === "—" ? "" : text(row, "name"),
          code: text(row, "code") === "—" ? "" : text(row, "code"),
          city: text(row, "city") === "—" ? "" : text(row, "city"),
        }),
        payload: (values) => values,
      }}
    />
  );
}

export function StaffPage() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  const role = effectiveRole(user, pin?.role || null);
  const canSetPin = (!pin?.role && user?.platformRole === "platform_owner") || role === "owner";
  const [pinNote, setPinNote] = useState("");
  const [pinSaving, setPinSaving] = useState(false);
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const columns: DataGridColumn<Row>[] = [
    {
      key: "name",
      label: t("fields.name"),
      sortable: true,
      render: (row) => `${text(row, "first_name")} ${text(row, "last_name")}`,
    },
    { key: "email", label: t("fields.email"), sortable: true },
    { key: "role", label: t("fields.role"), sortable: true, render: (row) => t(`roles.${String(row.role)}`) },
  ];
  return (
    <ResourcePage
      resource="staff"
      titleKey="pages.staff"
      defaultSort="name"
      columns={columns}
      card={(row) => `${text(row, "first_name")} ${text(row, "last_name")} · ${t(`roles.${String(row.role)}`)}`}
      fields={[
        { name: "firstName", labelKey: "fields.firstName" },
        { name: "lastName", labelKey: "fields.lastName" },
        { name: "email", labelKey: "fields.email", hintKey: "hints.emailRequired" },
        {
          name: "role",
          labelKey: "fields.role",
          type: "select",
          options: [
            { value: "manager", labelKey: "roles.manager" },
            { value: "technician", labelKey: "roles.technician" },
            { value: "viewer", labelKey: "roles.viewer" },
            { value: "owner", labelKey: "roles.owner" },
          ],
        },
        ...(canSetPin ? [{ name: "pin", labelKey: "pin.label", hintKey: "hints.pin" }] : []),
      ]}
      toPayload={(values) => ({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        role: values.role,
        pin: values.pin || "",
      })}
      canEdit={canAdmin(user, pin?.role || null)}
      edit={{
        fields: [
          {
            name: "role",
            labelKey: "fields.role",
            type: "select",
            options: [
              { value: "manager", labelKey: "roles.manager" },
              { value: "technician", labelKey: "roles.technician" },
              { value: "viewer", labelKey: "roles.viewer" },
              { value: "owner", labelKey: "roles.owner" },
            ],
          },
        ],
        values: (row) => ({ role: String(row.role || "technician") }),
        payload: (values) => ({ role: values.role }),
      }}
      sheetExtra={
        canSetPin
          ? (row) => (
              <form
                className="relative grid gap-2 border-t border-border pt-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const pinValue = pinDrafts[String(row.id)] || "";
                  setPinSaving(true);
                  const result = await dispatch(setStaffPin({ id: Number(row.id), pin: pinValue }));
                  setPinSaving(false);
                  setPinNote(setStaffPin.fulfilled.match(result) ? t("pin.saved") : String(result.payload || t("pin.invalid")));
                  if (setStaffPin.fulfilled.match(result)) void dispatch(fetchSettings());
                }}
              >
                <PanelCover show={pinSaving} label={t("grid.saving")} />
                <h3 className="text-sm font-bold">{t("pin.setFor")}</h3>
                <PinField
                  value={pinDrafts[String(row.id)] || ""}
                  onChange={(value) => setPinDrafts((current) => ({ ...current, [String(row.id)]: value }))}
                  required
                  placeholder={t("pin.label")}
                />
                <Button type="submit" className="relative h-12 overflow-hidden" disabled={pinSaving}>
                  {pinSaving ? <BusyDots label={t("grid.saving")} /> : t("pin.set")}
                </Button>
                {pinNote ? <p className="text-sm text-muted-foreground">{pinNote}</p> : null}
              </form>
            )
          : undefined
      }
    />
  );
}

export function AuditPage() {
  const { t } = useTranslation();
  const columns: DataGridColumn<Row>[] = [
    { key: "createdAt", label: t("fields.when"), sortable: true, render: (row) => text(row, "created_at") },
    { key: "action", label: t("fields.action"), sortable: true },
    { key: "entity", label: t("fields.kind"), render: (row) => text(row, "entity_type") },
    {
      key: "actor",
      label: t("fields.actor"),
      render: (row) => text(row, "email"),
    },
  ];
  return (
    <ResourcePage
      resource="audit"
      titleKey="pages.audit"
      defaultSort="createdAt"
      columns={columns}
      card={(row) => `${text(row, "action")} · ${text(row, "email")}`}
    />
  );
}
