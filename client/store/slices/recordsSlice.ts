import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { GridResponse, PaginationInfo } from "@shared/api";
import { api, formatAxiosError } from "@/lib/api";

export type GridQuery = {
  resource: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortDir?: "ASC" | "DESC";
  q?: string;
  from?: string;
  to?: string;
  status?: string;
  employeeId?: string;
};

type Bucket = {
  rows: Record<string, unknown>[];
  pagination: PaginationInfo | null;
  loading: boolean;
  error: string | null;
  query: Required<Omit<GridQuery, "resource">>;
};

const emptyQuery = { page: 1, limit: 25, sortBy: "", sortDir: "DESC" as const, q: "", from: "", to: "", status: "", employeeId: "" };

function bucket(): Bucket {
  return { rows: [], pagination: null, loading: false, error: null, query: { ...emptyQuery } };
}

export const fetchRecords = createAsyncThunk(
  "records/fetch",
  async (query: GridQuery, { rejectWithValue }) => {
    try {
      const { resource, ...params } = query;
      const { data } = await api.get<GridResponse<Record<string, unknown>>>(`/api/admin/${resource}`, {
        params,
      });
      return { resource, ...data, query };
    } catch (error) {
      return rejectWithValue({ resource: query.resource, error: formatAxiosError(error) });
    }
  },
);

export const updateVisit = createAsyncThunk(
  "records/updateVisit",
  async (
    body: { id: number; result?: string; status?: string; failReason?: string; retestAt?: string; retestNotes?: string },
    { rejectWithValue },
  ) => {
    try {
      const { id, ...payload } = body;
      const { data } = await api.patch(`/api/admin/visits/${id}`, payload);
      return data;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const updateRecord = createAsyncThunk(
  "records/update",
  async (body: { resource: string; id: number; payload: Record<string, unknown> }, { rejectWithValue }) => {
    try {
      const { data } = await api.patch(`/api/admin/${body.resource}/${body.id}`, body.payload);
      return data;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const decideReceipt = createAsyncThunk(
  "records/decideReceipt",
  async (body: { id: number; decision: "approved" | "rejected"; reason: string }, { rejectWithValue }) => {
    try {
      await api.post(`/api/admin/receipts/${body.id}/decision`, { decision: body.decision, reason: body.reason });
      return true;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const createRecord = createAsyncThunk(
  "records/create",
  async (
    body: { resource: string; payload: Record<string, unknown> },
    { rejectWithValue },
  ) => {
    try {
      const { data } = await api.post(`/api/admin/${body.resource}`, body.payload);
      return data;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

type RecordsState = {
  byKey: Record<string, Bucket>;
  saving: boolean;
  saveError: string | null;
};

const recordsSlice = createSlice({
  name: "records",
  initialState: { byKey: {}, saving: false, saveError: null } as RecordsState,
  reducers: {
    clearSaveError(state) {
      state.saveError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchRecords.pending, (state, action) => {
        const key = action.meta.arg.resource;
        state.byKey[key] = state.byKey[key] ?? bucket();
        state.byKey[key].loading = true;
        state.byKey[key].error = null;
      })
      .addCase(fetchRecords.fulfilled, (state, action) => {
        const key = action.payload.resource;
        state.byKey[key] = {
          rows: action.payload.data,
          pagination: action.payload.pagination,
          loading: false,
          error: null,
          query: {
            page: action.payload.query.page ?? 1,
            limit: action.payload.query.limit ?? 25,
            sortBy: action.payload.query.sortBy ?? "",
            sortDir: action.payload.query.sortDir ?? "DESC",
            q: action.payload.query.q ?? "",
            from: action.payload.query.from ?? "",
            to: action.payload.query.to ?? "",
            status: action.payload.query.status ?? "",
            employeeId: action.payload.query.employeeId ?? "",
          },
        };
      })
      .addCase(fetchRecords.rejected, (state, action) => {
        const payload = action.payload as { resource: string; error: string } | undefined;
        const key = payload?.resource ?? action.meta.arg.resource;
        state.byKey[key] = state.byKey[key] ?? bucket();
        state.byKey[key].loading = false;
        state.byKey[key].error = payload?.error ?? "Something went wrong.";
      })
      .addCase(createRecord.pending, (state) => {
        state.saving = true;
        state.saveError = null;
      })
      .addCase(createRecord.fulfilled, (state) => {
        state.saving = false;
      })
      .addCase(createRecord.rejected, (state, action) => {
        state.saving = false;
        state.saveError = String(action.payload || "Something went wrong.");
      })
      .addCase(updateVisit.pending, (state) => {
        state.saving = true;
        state.saveError = null;
      })
      .addCase(updateVisit.fulfilled, (state) => {
        state.saving = false;
      })
      .addCase(updateVisit.rejected, (state, action) => {
        state.saving = false;
        state.saveError = String(action.payload || "Something went wrong.");
      })
      .addCase(updateRecord.pending, (state) => {
        state.saving = true;
        state.saveError = null;
      })
      .addCase(updateRecord.fulfilled, (state) => {
        state.saving = false;
      })
      .addCase(updateRecord.rejected, (state, action) => {
        state.saving = false;
        state.saveError = String(action.payload || "Something went wrong.");
      });
  },
});

export const { clearSaveError } = recordsSlice.actions;
export default recordsSlice.reducer;
