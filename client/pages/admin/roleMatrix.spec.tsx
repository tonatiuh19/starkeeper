import { configureStore } from "@reduxjs/toolkit";
import { cleanup, render, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "./AdminLayout";
import DayBoard from "./DayBoard";
import Settings from "./Settings";
import { CustomersPage, HistoryPage, RemindersPage, RenewalsPage } from "./lists";
import authReducer from "@/store/slices/authSlice";
import recordsReducer from "@/store/slices/recordsSlice";
import stationReducer from "@/store/slices/stationSlice";
import { api, pinStorage } from "@/lib/api";
import i18n from "@/i18n";
import type { TenantRole } from "@shared/api";

function sessionStore(role: TenantRole, platformRole: string | null = null) {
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
          platformRole,
          role,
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
        settings: { tenant: { name: "Highland", timezone: "America/Los_Angeles", shop_type: "star" }, settings: {}, selfPinSet: true },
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
}

function menu(role: TenantRole, path = "/admin", pin?: { role: TenantRole; name: string }) {
  if (pin) pinStorage.write("pin-token", pin.name, pin.role, "9");
  return render(
    <Provider store={sessionStore(role)}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<p>Home</p>} />
            <Route path="staff" element={<p>Staff page</p>} />
            <Route path="check-in" element={<p>Check-in page</p>} />
            <Route path="receipts" element={<p>Receipts page</p>} />
            <Route path="day" element={<p>Day page</p>} />
            <Route path="settings" element={<p>Settings page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

function link(view: ReturnType<typeof menu>, name: string) {
  return view.queryAllByRole("link", { name }).length > 0;
}

describe("role menus", () => {
  afterEach(() => {
    pinStorage.clear();
    cleanup();
    vi.restoreAllMocks();
  });

  it("gives each email its own menu", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockResolvedValue({ data: { tenant: { timezone: "America/Los_Angeles" }, settings: {}, selfPinSet: true } });

    const owner = menu("owner");
    expect(link(owner, "Check in")).toBeTruthy();
    expect(link(owner, "Staff")).toBeTruthy();
    expect(link(owner, "Day board")).toBeTruthy();
    expect(link(owner, "Reports")).toBeTruthy();
    expect(link(owner, "Settings")).toBeTruthy();
    expect(document.querySelector(".portal-shell.is-live")).toBeNull();
    cleanup();

    const manager = menu("manager");
    expect(link(manager, "Staff")).toBeTruthy();
    expect(link(manager, "Day board")).toBeTruthy();
    expect(link(manager, "Check in")).toBeTruthy();
    expect(document.querySelector(".portal-shell.is-live")).toBeNull();
    cleanup();

    const technician = menu("technician");
    expect(link(technician, "Check in")).toBeTruthy();
    expect(link(technician, "Inspections")).toBeTruthy();
    expect(link(technician, "History")).toBeTruthy();
    expect(link(technician, "Staff")).toBe(false);
    expect(link(technician, "Day board")).toBe(false);
    expect(link(technician, "Reports")).toBe(false);
    expect(link(technician, "Receipts")).toBe(false);
    expect(link(technician, "Settings")).toBe(false);
    expect(document.querySelector(".portal-shell.is-live")).toBeTruthy();
    cleanup();

    const viewer = menu("viewer");
    expect(link(viewer, "Day board")).toBeTruthy();
    expect(link(viewer, "Reports")).toBeTruthy();
    expect(link(viewer, "Receipts")).toBeTruthy();
    expect(link(viewer, "Customers")).toBeTruthy();
    expect(link(viewer, "Check in")).toBe(false);
    expect(link(viewer, "Staff")).toBe(false);
    expect(document.querySelector(".portal-shell.is-live")).toBeNull();
  });

  it("follows a shop PIN and refuses a personal PIN that would raise the menu", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockResolvedValue({ data: { tenant: { timezone: "America/Los_Angeles" }, settings: {}, selfPinSet: true } });

    const floor = menu("owner", "/admin", { role: "technician", name: "Sam Tech" });
    expect(document.querySelector(".portal-shell.is-live")).toBeTruthy();
    expect(document.body.textContent).toContain("Sam Tech");
    expect(link(floor, "Check in")).toBeTruthy();
    expect(link(floor, "Staff")).toBe(false);
    expect(link(floor, "Receipts")).toBe(false);
    cleanup();

    const managerPin = menu("owner", "/admin", { role: "manager", name: "Pat Manager" });
    expect(document.querySelector(".portal-shell.is-live")).toBeTruthy();
    expect(link(managerPin, "Staff")).toBeTruthy();
    expect(link(managerPin, "Day board")).toBeTruthy();
    cleanup();

    const viewerPin = menu("owner", "/admin", { role: "viewer", name: "Val Viewer" });
    expect(link(viewerPin, "Check in")).toBe(false);
    expect(link(viewerPin, "Staff")).toBe(false);
    expect(link(viewerPin, "Day board")).toBeTruthy();
    cleanup();

    const raised = menu("technician", "/admin", { role: "owner", name: "Alex Gomez" });
    expect(document.querySelector(".portal-shell.is-live")).toBeTruthy();
    expect(link(raised, "Staff")).toBe(false);
    expect(link(raised, "Settings")).toBe(false);
    expect(document.body.textContent).toContain("Technician");
    cleanup();

    const managerRaised = menu("manager", "/admin", { role: "owner", name: "Alex Gomez" });
    expect(document.querySelector(".portal-shell.is-live")).toBeNull();
    expect(link(managerRaised, "Staff")).toBeTruthy();
    expect(document.body.textContent).toContain("Manager");
  });

  it("sends a role off a page the menu does not include", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockResolvedValue({ data: { tenant: { timezone: "America/Los_Angeles" }, settings: {}, selfPinSet: true } });

    const viewer = menu("viewer", "/admin/staff");
    await waitFor(() => expect(viewer.getByText("Home")).toBeTruthy());
    expect(viewer.queryByText("Staff page")).toBeNull();
    cleanup();

    const technician = menu("technician", "/admin/receipts");
    await waitFor(() => expect(technician.getByText("Home")).toBeTruthy());
    expect(technician.queryByText("Receipts page")).toBeNull();
    cleanup();

    const checkIn = menu("viewer", "/admin/check-in");
    await waitFor(() => expect(checkIn.getByText("Home")).toBeTruthy());
    expect(checkIn.queryByText("Check-in page")).toBeNull();
  });

  it("keeps writes with the roles the API allows", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (String(url).includes("directory")) return { data: { data: [] } };
      if (String(url).includes("day")) return { data: { noSales: [], technicians: [], lookupGaps: [] } };
      if (String(url).includes("settings")) {
        return { data: { tenant: { name: "Highland", timezone: "America/Los_Angeles", shop_type: "star" }, settings: {}, selfPinSet: true } };
      }
      return { data: { data: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 0 } } };
    });

    const viewerCustomers = render(
      <Provider store={sessionStore("viewer")}>
        <CustomersPage />
      </Provider>,
    );
    expect(viewerCustomers.queryByRole("button", { name: "Add" })).toBeNull();
    cleanup();

    const techCustomers = render(
      <Provider store={sessionStore("technician")}>
        <CustomersPage />
      </Provider>,
    );
    expect(techCustomers.getByRole("button", { name: "Add" })).toBeTruthy();
    cleanup();

    pinStorage.write("pin-token", "Val Viewer", "viewer", "9");
    const ownerAsViewer = render(
      <Provider store={sessionStore("owner")}>
        <CustomersPage />
      </Provider>,
    );
    expect(ownerAsViewer.queryByRole("button", { name: "Add" })).toBeNull();
    pinStorage.clear();
    cleanup();

    for (const Page of [HistoryPage, RemindersPage, RenewalsPage]) {
      const viewer = render(
        <Provider store={sessionStore("viewer")}>
          <Page />
        </Provider>,
      );
      expect(viewer.queryByRole("button", { name: "Add" })).toBeNull();
      cleanup();
      const manager = render(
        <Provider store={sessionStore("manager")}>
          <Page />
        </Provider>,
      );
      expect(manager.getByRole("button", { name: "Add" })).toBeTruthy();
      cleanup();
    }

    const viewerDay = render(
      <Provider store={sessionStore("viewer")}>
        <DayBoard />
      </Provider>,
    );
    expect(viewerDay.getByRole("button", { name: "Clock in" })).toBeTruthy();
    expect(viewerDay.queryByRole("button", { name: "Close the day" })).toBeNull();
    cleanup();

    const managerDay = render(
      <Provider store={sessionStore("manager")}>
        <DayBoard />
      </Provider>,
    );
    expect(managerDay.getByRole("button", { name: "Close the day" })).toBeTruthy();
    cleanup();

    const viewerShop = render(
      <Provider store={sessionStore("viewer")}>
        <Settings />
      </Provider>,
    );
    expect(viewerShop.queryByRole("button", { name: "Save shop" })).toBeNull();
    expect(viewerShop.getByRole("button", { name: "Save PIN" })).toBeTruthy();
    cleanup();

    const managerShop = render(
      <Provider store={sessionStore("manager")}>
        <Settings />
      </Provider>,
    );
    expect(managerShop.queryByRole("button", { name: "Save shop" })).toBeNull();
    cleanup();

    const ownerShop = render(
      <Provider store={sessionStore("owner")}>
        <Settings />
      </Provider>,
    );
    expect(ownerShop.getByRole("button", { name: "Save shop" })).toBeTruthy();
  });
});
