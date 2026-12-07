import { render, cleanup } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import PortalShell from "./PortalShell";
import { store } from "@/store";
import { verifyOtp } from "@/store/slices/authSlice";
import { api, consoleLock, pinStorage } from "@/lib/api";
import { LayoutDashboard } from "lucide-react";
import i18n from "@/i18n";

describe("admin shell", () => {
  afterEach(() => {
    pinStorage.clear();
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders category labels and the mobile tab bar", async () => {
    await i18n.changeLanguage("en");
    store.dispatch(
      verifyOtp.fulfilled(
        {
          token: "test-token",
          user: {
            id: 1,
            email: "alex@disruptinglabs.com",
            firstName: "Alex",
            lastName: "Gomez",
            platformRole: "platform_owner",
            role: "owner",
            tenantId: 1,
            tenantSlug: "ontario",
            tenantName: "Ontario",
            memberships: [
              { tenantId: 1, tenantSlug: "ontario", tenantName: "Ontario", role: "owner" },
            ],
          },
        },
        "",
        { email: "alex@disruptinglabs.com", code: "000000" },
      ),
    );

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/admin"]}>
          <Routes>
            <Route
              path="/admin"
              element={
                <PortalShell
                  loginPath="/login"
                  tabs={["/admin"]}
                  nav={[
                    { to: "/admin", end: true, labelKey: "pages.dashboard", icon: LayoutDashboard, section: "sections.floor" },
                    { to: "/admin/settings", labelKey: "pages.settings", icon: LayoutDashboard, section: "sections.setup", roles: ["owner"] },
                  ]}
                />
              }
            >
              <Route index element={<p>Home</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(document.querySelector(".portal-tabbar")).toBeTruthy();
    expect(document.querySelectorAll(".portal-nav-section").length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain("Floor");
    expect(document.body.textContent).toContain("Setup");
  });

  it("shows the counter after a floor PIN", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockResolvedValue({ data: { tenant: { timezone: "America/Los_Angeles" }, settings: {}, selfPinSet: true } });
    store.dispatch(
      verifyOtp.fulfilled(
        {
          token: "test-token",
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
            memberships: [{ tenantId: 1, tenantSlug: "highland", tenantName: "Highland", role: "owner" }],
          },
        },
        "",
        { email: "alex@disruptinglabs.com", code: "000000" },
      ),
    );
    pinStorage.write("pin-token", "Sam Tech", "technician", "9");
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/admin"]}>
          <Routes>
            <Route
              path="/admin"
              element={
                <PortalShell
                  loginPath="/login"
                  tabs={["/admin"]}
                  nav={[
                    { to: "/admin", end: true, labelKey: "pages.dashboard", icon: LayoutDashboard, section: "sections.floor" },
                    { to: "/admin/settings", labelKey: "pages.settings", icon: LayoutDashboard, section: "sections.setup", roles: ["owner"] },
                  ]}
                />
              }
            >
              <Route index element={<p>Bay</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>,
    );
    expect(document.querySelector(".portal-shell.is-live")).toBeTruthy();
    expect(document.body.textContent).toContain("Sam Tech");
    expect(document.body.textContent).toContain("Bay");
  });

  it("hides the console while the PIN screen is up", async () => {
    await i18n.changeLanguage("en");
    consoleLock.arm();
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/admin"]}>
          <Routes>
            <Route
              path="/admin"
              element={
                <PortalShell
                  loginPath="/login"
                  tabs={["/admin"]}
                  nav={[{ to: "/admin", end: true, labelKey: "pages.dashboard", icon: LayoutDashboard, section: "sections.floor" }]}
                />
              }
            >
              <Route index element={<p>Bay</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>,
    );
    expect(document.body.textContent).not.toContain("Bay");
    expect(document.body.textContent).toContain("Enter a PIN");
  });
});
