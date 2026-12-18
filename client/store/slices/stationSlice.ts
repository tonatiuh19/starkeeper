import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import axios from "axios";
import type {
  DashboardSummary,
  FailEstimate,
  ReportSummary,
  VehicleReportDetail,
  VehicleReportRow,
  VehicleReportStatus,
} from "@shared/api";
import { api, formatAxiosError, pinStorage } from "@/lib/api";

type StationState = {
  dashboard: DashboardSummary | null;
  dashboardLoading: boolean;
  reports: ReportSummary | null;
  reportsLoading: boolean;
  estimate: (FailEstimate & { disclaimer?: string }) | null;
  estimateLoading: boolean;
  settings: {
    tenant: Record<string, unknown> | null;
    settings: Record<string, string | null>;
    selfPinSet?: boolean;
  } | null;
  error: string | null;
  checkInResult: { visitId: number; guidance: FailEstimate; drive?: { counterRisk: string; flags: string[] }; starShops?: Record<string, unknown>[] } | null;
  checkInLoading: boolean;
  openVisitId: number | null;
  directory: { id: number; first_name: string; last_name: string; role: string }[];
  starShops: { id: number; name: string; ard_number: string | null }[];
  day: Record<string, unknown> | null;
};

const initialState: StationState = {
  dashboard: null,
  dashboardLoading: false,
  reports: null,
  reportsLoading: false,
  estimate: null,
  estimateLoading: false,
  settings: null,
  error: null,
  checkInResult: null,
  checkInLoading: false,
  openVisitId: null,
  directory: [],
  starShops: [],
  day: null,
};

export const fetchDashboard = createAsyncThunk("station/dashboard", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<DashboardSummary>("/api/admin/dashboard");
    return data;
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

export const fetchReports = createAsyncThunk("station/reports", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<ReportSummary>("/api/admin/reports/summary");
    return data;
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

export const estimateYear = createAsyncThunk("station/estimate", async (year: number, { rejectWithValue }) => {
  try {
    const { data } = await api.get("/api/admin/estimator", { params: { year } });
    return data as FailEstimate & { disclaimer?: string };
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

export const submitCheckIn = createAsyncThunk(
  "station/checkIn",
  async (payload: Record<string, unknown>, { rejectWithValue }) => {
    try {
      const { data } = await api.post("/api/admin/check-ins", payload);
      return data as { visitId: number; guidance: FailEstimate };
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.data?.code === "open_visit") {
        return rejectWithValue(error.response.data as { code: string; visitId: number; error: string });
      }
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const verifyPin = createAsyncThunk("station/pin", async (pin: string, { rejectWithValue }) => {
  try {
    const { data } = await api.post("/api/auth/pin/verify", { pin });
    pinStorage.write(
      String(data.pinToken),
      `${data.firstName} ${data.lastName}`.trim(),
      String(data.role || ""),
      String(data.userId || ""),
    );
    return data as { firstName: string; lastName: string; role: string; userId: number };
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

export const saveShop = createAsyncThunk(
  "station/shop",
  async (
    body: { shopType: string; ardNumber: string; noSaleDailyLimit: number; idleLockMinutes?: number; serviceMode?: "smog" | "safety" },
    { rejectWithValue },
  ) => {
    try {
      await api.patch("/api/admin/settings/shop", body);
      return true;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const setStaffPin = createAsyncThunk(
  "station/staffPin",
  async (body: { id: number; pin: string }, { rejectWithValue }) => {
    try {
      await api.post(`/api/admin/staff/${body.id}/pin`, { pin: body.pin });
      return true;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const setPin = createAsyncThunk(
  "station/setPin",
  async (body: { pin: string; currentPin?: string }, { rejectWithValue }) => {
    try {
      await api.post("/api/auth/pin/set", body);
      return true;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const lookupVin = createAsyncThunk(
  "station/lookup",
  async (
    body: {
      provider: "bar" | "autocheck" | "vinaudit";
      vin: string;
      summary?: string;
      manual?: {
        starRequired: boolean;
        refereeDirected?: boolean;
        tests?: Array<{ result: "pass" | "fail"; testDate?: string }>;
      };
    },
    { rejectWithValue },
  ) => {
    try {
      const { data } = await api.post("/api/admin/lookups", body);
      return data as {
        configured: boolean;
        source?: "api" | "public_page" | "none" | "cache";
        summary: string;
        reportId?: string | null;
        program?: { starRequired?: boolean } | null;
      };
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export type { VehicleReportRow, VehicleReportDetail };

export const fetchVehicleReports = createAsyncThunk(
  "station/vehicleReports",
  async (visitId: number, { rejectWithValue }) => {
    try {
      const { data } = await api.get(`/api/admin/visits/${visitId}/vehicle-reports`);
      return data as { data: VehicleReportRow[]; mode: "sandbox" | "live"; retentionDays: number };
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const createVehicleReport = createAsyncThunk(
  "station/vehicleReportCreate",
  async (body: { visitId: number; consentName: string }, { rejectWithValue }) => {
    try {
      const { data } = await api.post(`/api/admin/visits/${body.visitId}/vehicle-reports`, {
        consentName: body.consentName,
        consent: true,
      });
      return data as {
        id: number;
        mode: "sandbox" | "live";
        status: VehicleReportStatus;
        etaSeconds?: number | null;
        errorCode?: string | null;
        expiresAt: string;
      };
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

/** One status check. With wait, the API holds up to that many seconds for a pending hub job. */
export const fetchVehicleReport = createAsyncThunk(
  "station/vehicleReport",
  async (body: { id: number; wait?: number }, { rejectWithValue }) => {
    try {
      const { data } = await api.get(`/api/admin/vehicle-reports/${body.id}`, {
        params: body.wait ? { wait: body.wait } : undefined,
        timeout: 45_000,
      });
      return data as VehicleReportDetail;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const fetchVehicleReportHtml = createAsyncThunk(
  "station/vehicleReportHtml",
  async (id: number, { rejectWithValue }) => {
    try {
      const { data } = await api.get(`/api/admin/vehicle-reports/${id}/html`);
      return String((data as { html: string }).html);
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const uploadVisitPhoto = createAsyncThunk(
  "station/photo",
  async (body: { visitId: number; kind: "plate" | "car" | "report"; dataUrl: string }, { rejectWithValue }) => {
    try {
      await api.post(`/api/admin/visits/${body.visitId}/photos`, { kind: body.kind, dataUrl: body.dataUrl });
      return true;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const fetchStarShops = createAsyncThunk("station/starShops", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get("/api/admin/star-shops");
    return data.data as StationState["starShops"];
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

export const fetchDirectory = createAsyncThunk("station/directory", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get("/api/admin/directory");
    return data.data as StationState["directory"];
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

export const punchClock = createAsyncThunk("station/punch", async (action: "in" | "out", { rejectWithValue }) => {
  try {
    await api.post("/api/admin/punches", { action });
    return true;
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

export const closeCash = createAsyncThunk(
  "station/cash",
  async (body: { businessDate: string; cashCents: number; cardCents: number }, { rejectWithValue }) => {
    try {
      const { data } = await api.post("/api/admin/cash-closes", body);
      return data as { varianceCents: number };
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const recordNoSale = createAsyncThunk(
  "station/noSale",
  async (body: { visitId: number; reason: string; note: string; returnOn?: string }, { rejectWithValue }) => {
    try {
      await api.post(`/api/admin/visits/${body.visitId}/no-sale`, body);
      return true;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const fetchDay = createAsyncThunk("station/day", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get("/api/admin/reports/day");
    return data as Record<string, unknown>;
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

export const fetchSettings = createAsyncThunk("station/settings", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get("/api/admin/settings");
    return data as StationState["settings"];
  } catch (error) {
    return rejectWithValue(formatAxiosError(error));
  }
});

const stationSlice = createSlice({
  name: "station",
  initialState,
  reducers: {
    clearCheckIn(state) {
      state.checkInResult = null;
      state.error = null;
      state.openVisitId = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchDashboard.pending, (state) => {
        state.dashboardLoading = true;
        state.error = null;
      })
      .addCase(fetchDashboard.fulfilled, (state, action) => {
        state.dashboardLoading = false;
        state.dashboard = action.payload;
      })
      .addCase(fetchDashboard.rejected, (state, action) => {
        state.dashboardLoading = false;
        state.error = String(action.payload || "");
      })
      .addCase(fetchReports.pending, (state) => {
        state.reportsLoading = true;
      })
      .addCase(fetchReports.fulfilled, (state, action) => {
        state.reportsLoading = false;
        state.reports = action.payload;
      })
      .addCase(fetchReports.rejected, (state, action) => {
        state.reportsLoading = false;
        state.error = String(action.payload || "");
      })
      .addCase(estimateYear.pending, (state) => {
        state.estimateLoading = true;
        state.error = null;
      })
      .addCase(estimateYear.fulfilled, (state, action) => {
        state.estimateLoading = false;
        state.estimate = action.payload;
      })
      .addCase(estimateYear.rejected, (state, action) => {
        state.estimateLoading = false;
        state.error = String(action.payload || "");
      })
      .addCase(submitCheckIn.pending, (state) => {
        state.checkInLoading = true;
        state.error = null;
      })
      .addCase(submitCheckIn.fulfilled, (state, action) => {
        state.checkInLoading = false;
        state.checkInResult = action.payload;
      })
      .addCase(submitCheckIn.rejected, (state, action) => {
        state.checkInLoading = false;
        const payload = action.payload as { code?: string; visitId?: number; error?: string } | string;
        if (payload && typeof payload === "object" && payload.code === "open_visit") {
          state.openVisitId = payload.visitId ?? null;
          state.error = payload.error || "";
          return;
        }
        state.openVisitId = null;
        state.error = String(payload || "");
      })
      .addCase(fetchDirectory.fulfilled, (state, action) => {
        state.directory = action.payload;
      })
      .addCase(fetchStarShops.fulfilled, (state, action) => {
        state.starShops = action.payload;
      })
      .addCase(fetchDay.fulfilled, (state, action) => {
        state.day = action.payload;
      })
      .addCase(fetchDay.rejected, (state, action) => {
        state.day = state.day ?? { noSales: [], technicians: [], lookupGaps: [] };
        state.error = String(action.payload || "");
      })
      .addCase(fetchSettings.fulfilled, (state, action) => {
        state.settings = action.payload;
      })
      .addCase(fetchSettings.rejected, (state, action) => {
        state.settings = state.settings ?? { tenant: null, settings: {}, selfPinSet: false };
        state.error = String(action.payload || "");
      });
  },
});

export const { clearCheckIn } = stationSlice.actions;
export default stationSlice.reducer;
