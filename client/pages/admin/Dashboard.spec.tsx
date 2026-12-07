import { configureStore } from "@reduxjs/toolkit";
import { cleanup, render, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Dashboard from "./Dashboard";
import authReducer from "@/store/slices/authSlice";
import recordsReducer from "@/store/slices/recordsSlice";
import stationReducer from "@/store/slices/stationSlice";
import { api, pinStorage } from "@/lib/api";
import i18n from "@/i18n";

describe("bay overview", () => {
  afterEach(() => {
    pinStorage.clear();
    cleanup();
    vi.restoreAllMocks();
  });

  it("hides owner follow-up after a technician PIN", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockResolvedValue({
      data: {
        checkedInToday: 0,
        awaitingInspection: 1,
        openReminders: 0,
        draftReceipts: 0,
        bay: [{ id: 3, plate: "6NPJ387", status: "checked_in", checkedInAt: "", firstName: "Ada", lastName: "Lane", result: null }],
        stuck: null,
      },
    });
    const bayStore = configureStore({
      reducer: { auth: authReducer, records: recordsReducer, station: stationReducer },
      preloadedState: {
        auth: {
          token: "test",
          user: {
            id: 1,
            email: "alex@disruptinglabs.com",
            firstName: "Alex",
            lastName: "Gomez",
            platformRole: "platform_owner",
            role: "owner",
            tenantId: 1,
            tenantSlug: "highland",
            tenantName: "Highland",
            memberships: [],
          },
          loading: false,
          requestingOtp: false,
          verifyingOtp: false,
          error: null,
          otpSent: false,
        },
        station: {
          dashboard: {
            checkedInToday: 1,
            awaitingInspection: 1,
            openReminders: 4,
            draftReceipts: 0,
            bay: [{ id: 3, plate: "6NPJ387", status: "checked_in", checkedInAt: "", firstName: "Ada", lastName: "Lane", result: null }],
            stuck: { noSales: 2, pendingDiscounts: 1, remindersDue: 4 },
          },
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
        },
      },
    });
    const view = render(
      <Provider store={bayStore}>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </Provider>,
    );
    expect(view.getByText("No-sales")).toBeTruthy();
    pinStorage.write("pin-token", "Sam Tech", "technician", "9");
    await waitFor(() => expect(view.queryByText("No-sales")).toBeNull());
    expect(view.getByText("6NPJ387")).toBeTruthy();
  });
});
