import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { AuthResponse, AuthUser } from "@shared/api";
import { api, consoleLock, formatAxiosError, pinStorage, tokenStorage } from "@/lib/api";

type AuthState = {
  token: string | null;
  user: AuthUser | null;
  loading: boolean;
  requestingOtp: boolean;
  verifyingOtp: boolean;
  error: string | null;
  otpSent: boolean;
};

const initialState: AuthState = {
  token: tokenStorage.read(),
  user: null,
  loading: false,
  requestingOtp: false,
  verifyingOtp: false,
  error: null,
  otpSent: false,
};

export const requestOtp = createAsyncThunk(
  "auth/requestOtp",
  async (email: string, { rejectWithValue }) => {
    try {
      await api.post("/api/auth/otp/request", { email });
      return true;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const verifyOtp = createAsyncThunk(
  "auth/verifyOtp",
  async (body: { email: string; code: string }, { rejectWithValue }) => {
    try {
      const { data } = await api.post<AuthResponse>("/api/auth/otp/verify", body);
      tokenStorage.write(data.token);
      pinStorage.clear();
      return data;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

export const fetchMe = createAsyncThunk("auth/me", async (_, { rejectWithValue }) => {
  try {
    const { data } = await api.get<{ user: AuthUser; token?: string; consoleLocked?: boolean }>("/api/auth/me");
    if (data.token) tokenStorage.write(data.token);
    if (data.consoleLocked) consoleLock.arm();
    return data;
  } catch (error) {
    tokenStorage.clear();
    return rejectWithValue(formatAxiosError(error));
  }
});

export const switchTenant = createAsyncThunk(
  "auth/switchTenant",
  async (tenantId: number, { rejectWithValue }) => {
    try {
      const { data } = await api.post<AuthResponse>("/api/auth/switch-tenant", { tenantId });
      tokenStorage.write(data.token);
      pinStorage.clear();
      return data;
    } catch (error) {
      return rejectWithValue(formatAxiosError(error));
    }
  },
);

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    logout(state) {
      state.token = null;
      state.user = null;
      state.otpSent = false;
      state.error = null;
      tokenStorage.clear();
      pinStorage.clear();
      consoleLock.clear();
    },
    clearAuthError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(requestOtp.pending, (state) => {
        state.requestingOtp = true;
        state.error = null;
      })
      .addCase(requestOtp.fulfilled, (state) => {
        state.requestingOtp = false;
        state.otpSent = true;
      })
      .addCase(requestOtp.rejected, (state, action) => {
        state.requestingOtp = false;
        state.error = String(action.payload || "Something went wrong.");
      })
      .addCase(verifyOtp.pending, (state) => {
        state.verifyingOtp = true;
        state.error = null;
      })
      .addCase(verifyOtp.fulfilled, (state, action) => {
        state.verifyingOtp = false;
        state.token = action.payload.token;
        state.user = action.payload.user;
      })
      .addCase(verifyOtp.rejected, (state, action) => {
        state.verifyingOtp = false;
        state.error = String(action.payload || "Something went wrong.");
      })
      .addCase(fetchMe.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchMe.fulfilled, (state, action) => {
        state.loading = false;
        state.user = action.payload.user;
        if (action.payload.token) state.token = action.payload.token;
      })
      .addCase(fetchMe.rejected, (state) => {
        state.loading = false;
        state.token = null;
        state.user = null;
      })
      .addCase(switchTenant.fulfilled, (state, action) => {
        state.token = action.payload.token;
        state.user = action.payload.user;
      });
  },
});

export const { logout, clearAuthError } = authSlice.actions;
export default authSlice.reducer;
