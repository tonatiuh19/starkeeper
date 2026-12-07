import { FormEvent, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PageFrame } from "@/components/portal/PortalShell";
import { DataGrid, type DataGridColumn } from "@/components/ui/data-grid";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BusyDots, PanelCover } from "@/components/ui/busy";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { clearSaveError, createRecord, fetchRecords, updateRecord } from "@/store/slices/recordsSlice";
import { fetchDirectory } from "@/store/slices/stationSlice";

type Field = {
  name: string;
  labelKey: string;
  hintKey?: string;
  type?: "text" | "number" | "date" | "select";
  options?: { value: string; labelKey: string }[];
};

type Row = Record<string, unknown>;

type EditConfig = {
  fields: Field[];
  values: (row: Row) => Record<string, string>;
  payload: (values: Record<string, string>, row: Row) => Record<string, unknown>;
  locked?: (row: Row) => boolean;
};

type Props = {
  resource: string;
  titleKey: string;
  leadKey?: string;
  columns: DataGridColumn<Row>[];
  defaultSort: string;
  fields?: Field[];
  toPayload?: (values: Record<string, string>) => Record<string, unknown>;
  card: (row: Row) => string;
  renderCard?: (row: Row) => ReactNode;
  reloadToken?: number;
  statuses?: { value: string; labelKey: string }[];
  canEdit?: boolean;
  edit?: EditConfig;
  sheetExtra?: (row: Row) => ReactNode;
  openRowId?: number;
};

function fieldControl(field: Field, value: string | undefined, readOnly: boolean, describedBy?: string) {
  const className = "h-11 w-full border border-input bg-background px-3 font-normal";
  if (field.type === "select") {
    return (
      <select name={field.name} defaultValue={value || field.options?.[0]?.value} disabled={readOnly} className={className}>
        {field.options?.map((option) => (
          <option key={option.value} value={option.value}>
            {option.labelKey}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      name={field.name}
      type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      defaultValue={value || ""}
      readOnly={readOnly}
      aria-describedby={describedBy}
      className={className}
    />
  );
}

export default function ResourcePage({
  resource,
  titleKey,
  leadKey,
  columns,
  defaultSort,
  fields,
  toPayload,
  card,
  renderCard,
  reloadToken = 0,
  statuses,
  canEdit = false,
  edit,
  sheetExtra,
  openRowId,
}: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const bucket = useAppSelector((s) => s.records.byKey[resource]);
  const saving = useAppSelector((s) => s.records.saving);
  const saveError = useAppSelector((s) => s.records.saveError);
  const [q, setQ] = useState("");
  const [sortBy, setSortBy] = useState(defaultSort);
  const [sortDir, setSortDir] = useState<"ASC" | "DESC">("DESC");
  const [page, setPage] = useState(1);
  const [nonce, setNonce] = useState(0);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const directory = useAppSelector((s) => s.station.directory);

  useEffect(() => {
    void dispatch(fetchDirectory());
  }, [dispatch]);

  useEffect(() => {
    void dispatch(fetchRecords({ resource, page, limit: 25, sortBy, sortDir, q, from, to, status, employeeId }));
  }, [dispatch, resource, page, sortBy, sortDir, q, from, to, status, employeeId, nonce, reloadToken]);

  useEffect(() => {
    if (!openRowId) return;
    const row = (bucket?.rows ?? []).find((item) => Number(item.id) === openRowId);
    if (row) setSelected(row);
  }, [bucket, openRowId]);

  useEffect(() => {
    if (!selected) return;
    const next = (bucket?.rows ?? []).find((row) => row.id === selected.id);
    if (next && next !== selected) setSelected(next);
  }, [bucket, selected]);

  const onSort = (key: string) => {
    setPage(1);
    if (sortBy === key) setSortDir((dir) => (dir === "ASC" ? "DESC" : "ASC"));
    else {
      setSortBy(key);
      setSortDir("ASC");
    }
  };

  const readForm = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const values: Record<string, string> = {};
    data.forEach((value, key) => {
      values[key] = String(value);
    });
    return values;
  };

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = readForm(event.currentTarget);
    const payload = toPayload ? toPayload(values) : values;
    const result = await dispatch(createRecord({ resource, payload }));
    if (createRecord.fulfilled.match(result)) {
      dispatch(clearSaveError());
      setAdding(false);
      setNonce((n) => n + 1);
    }
  };

  const onEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || !edit) return;
    const values = readForm(event.currentTarget);
    const result = await dispatch(
      updateRecord({ resource, id: Number(selected.id), payload: edit.payload(values, selected) }),
    );
    if (updateRecord.fulfilled.match(result)) {
      dispatch(clearSaveError());
      setNonce((n) => n + 1);
    }
  };

  const detailColumns = columns.filter((column) => column.key !== "actions");
  const editValues = selected && edit ? edit.values(selected) : {};
  const locked = Boolean(selected && edit?.locked?.(selected));

  return (
    <div className="min-w-0">
      <PageFrame
        title={t(titleKey)}
        lead={leadKey ? t(leadKey) : undefined}
        action={
          fields && fields.length > 0 && canEdit ? (
            <Button type="button" className="h-12" onClick={() => { dispatch(clearSaveError()); setAdding(true); }}>
              {t("grid.add")}
            </Button>
          ) : null
        }
      />
      <form
        className="mb-4 grid min-w-0 gap-2 border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setPage(1);
          setFrom(String(data.get("from") || ""));
          setTo(String(data.get("to") || ""));
          setStatus(String(data.get("status") || ""));
          setEmployeeId(String(data.get("employeeId") || ""));
        }}
      >
        <label className="grid gap-1 text-xs font-semibold">
          {t("grid.from")}
          <input name="from" type="date" defaultValue={from} className="h-11 border border-input bg-background px-2 font-normal" />
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          {t("grid.to")}
          <input name="to" type="date" defaultValue={to} className="h-11 border border-input bg-background px-2 font-normal" />
        </label>
        {statuses ? (
          <label className="grid gap-1 text-xs font-semibold">
            {t("fields.status")}
            <select name="status" defaultValue={status} className="h-11 border border-input bg-background px-2 font-normal">
              <option value="">{t("grid.any")}</option>
              {statuses.map((item) => (
                <option key={item.value} value={item.value}>
                  {t(item.labelKey)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="grid gap-1 text-xs font-semibold">
          {t("grid.employee")}
          <select name="employeeId" defaultValue={employeeId} className="h-11 border border-input bg-background px-2 font-normal">
            <option value="">{t("grid.any")}</option>
            {directory.map((person) => (
              <option key={person.id} value={person.id}>
                {person.first_name} {person.last_name}
              </option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-2 lg:col-span-4">
          <Button type="submit" variant="outline" className="h-11">
            {t("grid.apply")}
          </Button>
        </div>
      </form>
      <form
        className="mb-4 flex min-w-0 flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          const next = new FormData(event.currentTarget).get("q");
          setPage(1);
          setQ(String(next ?? "").trim());
        }}
      >
        <input
          name="q"
          aria-label={t("grid.search")}
          placeholder={t("grid.search")}
          className="h-11 min-w-0 flex-1 border border-input bg-card px-3 text-base"
        />
        <Button type="submit" variant="outline" className="h-11">
          {t("grid.search")}
        </Button>
      </form>
      {saveError && !adding && !selected ? <p className="mb-3 text-sm text-destructive">{saveError}</p> : null}
      {bucket?.error ? <p className="mb-3 text-sm text-destructive">{bucket.error}</p> : null}
      <DataGrid
        data={bucket?.rows ?? []}
        columns={columns}
        rowKey={(row) => String(row.id)}
        sortBy={sortBy}
        sortDir={sortDir}
        onSort={onSort}
        pagination={bucket?.pagination}
        onPageChange={setPage}
        isLoading={bucket?.loading ?? !bucket}
        onRowClick={(row) => {
          dispatch(clearSaveError());
          setSelected(row);
        }}
        mobileCard={(row) => renderCard?.(row) ?? <p className="text-sm font-semibold">{card(row)}</p>}
      />

      <Dialog open={adding} onOpenChange={(open) => { if (!saving) setAdding(open); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto border-border bg-card shadow-[6px_6px_0_0_hsl(var(--star))]">
          <div className="relative">
          <PanelCover show={saving} label={t("grid.saving")} />
          <DialogHeader>
            <DialogTitle>{t("grid.add")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={onCreate} className="grid gap-3">
            {fields?.map((field) => (
              <div key={field.name} className="field-hint-wrap grid min-w-0 gap-1">
              <label className="grid min-w-0 gap-1 text-sm font-semibold">
                {t(field.labelKey)}
                {field.type === "select" ? (
                  <select name={field.name} className="h-11 border border-input bg-background px-2 font-normal" defaultValue={field.options?.[0]?.value}>
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {t(option.labelKey)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    name={field.name}
                    type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                    aria-describedby={field.hintKey ? `${field.name}-hint` : undefined}
                    className="h-11 border border-input bg-background px-3 font-normal"
                  />
                )}
              </label>
              {field.hintKey ? <p id={`${field.name}-hint`} className="field-hint">{t(field.hintKey)}</p> : null}
              </div>
            ))}
            {saveError && adding ? <p className="text-sm text-destructive">{saveError}</p> : null}
            <Button type="submit" disabled={saving} className="relative h-12 overflow-hidden">
              {saving ? <BusyDots label={t("grid.saving")} /> : t("grid.save")}
            </Button>
          </form>
          </div>
        </DialogContent>
      </Dialog>

      <Sheet open={Boolean(selected)} onOpenChange={(open) => { if (!saving && !open) setSelected(null); }}>
        <SheetContent className="w-full overflow-y-auto border-border bg-card shadow-[-6px_0_0_0_hsl(var(--star))] sm:max-w-md">
          <div className="relative">
          <PanelCover show={saving} label={t("grid.saving")} />
          <SheetHeader>
            <SheetTitle>{selected ? card(selected) : t("grid.details")}</SheetTitle>
          </SheetHeader>
          {selected ? (
            <div className="mt-6 grid gap-4">
              <dl className="grid gap-3 text-sm">
                {detailColumns.map((column) => (
                  <div key={column.key} className="min-w-0">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{column.label}</dt>
                    <dd className="mt-1 break-words">{column.render ? column.render(selected, 0) : String(selected[column.key] ?? "—")}</dd>
                  </div>
                ))}
              </dl>
              {edit && canEdit ? (
                locked ? (
                  <p className="text-sm text-muted-foreground">{t("grid.locked")}</p>
                ) : (
                  <form key={String(selected.id)} onSubmit={onEdit} className="grid gap-3 border-t border-border pt-4">
                    {edit.fields.map((field) => (
                      <div key={field.name} className="field-hint-wrap grid min-w-0 gap-1">
                      <label className="grid min-w-0 gap-1 text-sm font-semibold">
                        {t(field.labelKey)}
                        {field.type === "select"
                          ? (
                            <select name={field.name} defaultValue={editValues[field.name] || field.options?.[0]?.value} className="h-11 border border-input bg-background px-2 font-normal">
                              {field.options?.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {t(option.labelKey)}
                                </option>
                              ))}
                            </select>
                          )
                          : fieldControl(field, editValues[field.name], false, field.hintKey ? `${field.name}-edit-hint` : undefined)}
                      </label>
                      {field.hintKey ? <p id={`${field.name}-edit-hint`} className="field-hint">{t(field.hintKey)}</p> : null}
                      </div>
                    ))}
                    {saveError ? <p className="text-sm text-destructive">{saveError}</p> : null}
                    <Button type="submit" disabled={saving} className="relative h-12 overflow-hidden">
                      {saving ? <BusyDots label={t("grid.saving")} /> : t("grid.save")}
                    </Button>
                  </form>
                )
              ) : null}
              {sheetExtra ? sheetExtra(selected) : null}
            </div>
          ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
