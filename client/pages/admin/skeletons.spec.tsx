import { configureStore } from "@reduxjs/toolkit";
import { cleanup, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Dashboard from "./Dashboard";
import DayBoard from "./DayBoard";
import Estimator from "./Estimator";
import Reports from "./Reports";
import Settings from "./Settings";
import { DataGrid } from "@/components/ui/data-grid";
import authReducer from "@/store/slices/authSlice";
import recordsReducer from "@/store/slices/recordsSlice";
import stationReducer from "@/store/slices/stationSlice";
import { api } from "@/lib/api";
import i18n from "@/i18n";

function stationStore(station: Record<string, unknown>) {
  return configureStore({
    reducer: { auth: authReducer, records: recordsReducer, station: stationReducer },
    preloadedState: {
      auth: {
        token: "test",
        user: {
          id: 1,
          email: "person@example.test",
          firstName: "Test",
          lastName: "User",
          platformRole: null,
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
        ...station,
      },
    },
  });
}

describe("skeletons", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows bay cards instead of a loading sentence", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockReturnValue(new Promise(() => undefined) as ReturnType<typeof api.get>);
    const view = render(
      <Provider store={stationStore({ dashboardLoading: true })}>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </Provider>,
    );
    expect(view.getAllByRole("status", { name: "Loading the console" }).length).toBeGreaterThan(0);
    expect(view.queryByText("Loading the console")).toBeNull();
    expect(view.queryByText("No cars in the shop.")).toBeNull();
  });

  it("holds the day lists until the board arrives", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockReturnValue(new Promise(() => undefined) as ReturnType<typeof api.get>);
    const view = render(
      <Provider store={stationStore({})}>
        <DayBoard />
      </Provider>,
    );
    expect(view.getAllByRole("status", { name: "Loading the console" }).length).toBeGreaterThan(0);
    expect(view.queryByText("No records yet.")).toBeNull();
    expect(view.getByRole("button", { name: "Clock in" })).toBeTruthy();
  });

  it("holds shop settings until they arrive", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockReturnValue(new Promise(() => undefined) as ReturnType<typeof api.get>);
    const view = render(
      <Provider store={stationStore({})}>
        <Settings />
      </Provider>,
    );
    expect(view.getByRole("status", { name: "Loading the console" })).toBeTruthy();
    expect(view.queryByRole("button", { name: "Save shop" })).toBeNull();
    expect(view.queryByText("—")).toBeNull();
  });

  it("shows report figures as blocks and a compliance result as a card", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockReturnValue(new Promise(() => undefined) as ReturnType<typeof api.get>);
    const reports = render(
      <Provider store={stationStore({ reportsLoading: true })}>
        <Reports />
      </Provider>,
    );
    expect(reports.getByRole("status", { name: "Loading the console" })).toBeTruthy();
    expect(reports.queryByText("…")).toBeNull();
    cleanup();

    const estimate = render(
      <Provider store={stationStore({ estimateLoading: true })}>
        <Estimator />
      </Provider>,
    );
    expect(estimate.getByRole("status", { name: "Loading the console" })).toBeTruthy();
  });

  it("shows list cards while a grid is loading", async () => {
    await i18n.changeLanguage("en");
    const view = render(
      <DataGrid
        data={[]}
        columns={[{ key: "plate", label: "Plate" }]}
        rowKey={() => "1"}
        isLoading
        mobileCard={() => "card"}
      />,
    );
    expect(view.getByRole("status", { name: "Loading the console" })).toBeTruthy();
    expect(view.queryByText("No records yet.")).toBeNull();
  });
});
