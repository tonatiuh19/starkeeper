import { configureStore } from "@reduxjs/toolkit";
import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import CheckIn from "./CheckIn";
import DayBoard from "./DayBoard";
import Estimator from "./Estimator";
import { InspectionsPage, ReceiptsPage } from "./lists";
import authReducer from "@/store/slices/authSlice";
import recordsReducer from "@/store/slices/recordsSlice";
import stationReducer from "@/store/slices/stationSlice";
import { api, pinStorage } from "@/lib/api";
import i18n from "@/i18n";
import type { TenantRole } from "@shared/api";

function sessionStore(role: TenantRole, extra?: { openVisitId?: number | null }) {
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
        settings: null,
        error: null,
        checkInResult: null,
        checkInLoading: false,
        openVisitId: extra?.openVisitId ?? null,
        directory: [],
        starShops: [],
        day: null,
      },
    },
  });
}

function grid(data: Record<string, unknown>[]) {
  return { data: { data, pagination: { page: 1, limit: 25, total: data.length, totalPages: 1 } } };
}

describe("console screens", () => {
  afterEach(() => {
    pinStorage.clear();
    cleanup();
    vi.restoreAllMocks();
  });

  it("asks for a year and shows the 1975, 1999, and 2000 bands", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockImplementation(async (_url, config) => {
      const year = Number((config as { params?: { year?: number } } | undefined)?.params?.year);
      if (year === 1975) return { data: { subject: false, testType: null, failRatePct: null, riskLevel: null, matchedYear: null, note: "Before 1976." } };
      if (year === 1999) return { data: { subject: true, testType: "BAR-97", failRatePct: 15.84, riskLevel: "high", matchedYear: 1999, note: "Guidance." } };
      return { data: { subject: true, testType: "OIS", failRatePct: 16.89, riskLevel: "high", matchedYear: 2000, note: "Guidance." } };
    });
    const user = userEvent.setup();
    const view = render(
      <Provider store={sessionStore("owner")}>
        <Estimator />
      </Provider>,
    );
    await user.click(view.getByRole("button", { name: "Look up" }));
    expect(view.getByText("Enter a model year.")).toBeTruthy();
    expect(api.get).not.toHaveBeenCalled();

    await user.type(view.getByLabelText("Model year"), "1975");
    await user.click(view.getByRole("button", { name: "Look up" }));
    await waitFor(() => expect(view.getByText("Not in this estimator")).toBeTruthy());

    await user.clear(view.getByLabelText("Model year"));
    await user.type(view.getByLabelText("Model year"), "1999");
    await user.click(view.getByRole("button", { name: "Look up" }));
    await waitFor(() => expect(view.getByText("BAR-97")).toBeTruthy());

    await user.clear(view.getByLabelText("Model year"));
    await user.type(view.getByLabelText("Model year"), "2000");
    await user.click(view.getByRole("button", { name: "Look up" }));
    await waitFor(() => expect(view.getByText("OIS")).toBeTruthy());
  });

  it("lets a viewer clock in and keeps cash close with the owner", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockResolvedValue({ data: { noSales: [], technicians: [], lookupGaps: [] } });
    const viewer = render(
      <Provider store={sessionStore("viewer")}>
        <DayBoard />
      </Provider>,
    );
    expect(viewer.getByRole("button", { name: "Clock in" })).toBeTruthy();
    expect(viewer.queryByRole("button", { name: "Close the day" })).toBeNull();
    cleanup();
    const owner = render(
      <Provider store={sessionStore("owner")}>
        <DayBoard />
      </Provider>,
    );
    expect(owner.getByRole("button", { name: "Close the day" })).toBeTruthy();
  });

  it("stops a short no-sale note and a return with no day", async () => {
    await i18n.changeLanguage("en");
    vi.spyOn(api, "get").mockResolvedValue({ data: { data: [] } });
    const user = userEvent.setup();
    const view = render(
      <Provider store={sessionStore("owner", { openVisitId: 9 })}>
        <CheckIn />
      </Provider>,
    );
    await user.click(view.getByRole("button", { name: "Close this visit" }));
    expect(view.queryByRole("heading", { name: "Close this visit?" })).toBeNull();

    await user.type(view.getByPlaceholderText("Write at least one sentence"), "The customer will come back later.");
    await user.selectOptions(view.container.querySelector('select[name="noSaleReason"]') as HTMLSelectElement, "return_later");
    await user.click(view.getByRole("button", { name: "Close this visit" }));
    expect(view.getByText("Return day, if they are coming back")).toBeTruthy();
    expect(view.queryByRole("heading", { name: "Close this visit?" })).toBeNull();

    await user.type(view.getByLabelText("Return day, if they are coming back"), "2026-11-02");
    await user.click(view.getByRole("button", { name: "Close this visit" }));
    expect(view.getByRole("heading", { name: "Close this visit?" })).toBeTruthy();
  });

  it("keeps a closed visit locked, warns before a fail, and holds a technician discount", async () => {
    await i18n.changeLanguage("en");
    const pending = {
      id: 8,
      plate: "EDGE1",
      status: "checked_in",
      inspection_result: "pending",
      first_name: "Ada",
      last_name: "Lane",
      checked_in_at: "2026-10-28",
      vin: "1HGCM82633A004321",
    };
    vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (String(url).includes("directory")) return { data: { data: [] } };
      return grid([pending]);
    });
    vi.spyOn(api, "post").mockResolvedValue({ data: { id: 4, approval: "pending" } });
    vi.spyOn(api, "patch").mockResolvedValue({ data: { official: false } });
    const user = userEvent.setup();
    const tech = render(
      <Provider store={sessionStore("technician")}>
        <MemoryRouter>
          <InspectionsPage />
        </MemoryRouter>
      </Provider>,
    );
    await user.click((await tech.findAllByText("EDGE1"))[0]);
    expect(tech.getByRole("button", { name: "Pass" })).toBeTruthy();
    expect(tech.queryByRole("button", { name: "Sign off" })).toBeNull();
    await user.click(tech.getByRole("button", { name: "Fail" }));
    const when = document.querySelector('input[type="datetime-local"]') as HTMLInputElement;
    await user.type(when, "2026-11-01T09:30");
    await user.click(tech.getByRole("button", { name: "Save fail" }));
    expect(tech.getByRole("heading", { name: "Record a fail?" })).toBeTruthy();
    await user.click(tech.getByRole("button", { name: "Cancel" }));

    await user.type(tech.getByPlaceholderText("Amount in dollars"), "60");
    await user.type(tech.getByPlaceholderText("Discount in dollars"), "10");
    await user.click(tech.getByRole("button", { name: "Take payment" }));
    await waitFor(() => expect(tech.getByText("Waiting for a manager to approve the discount.")).toBeTruthy());
    const calls = vi.mocked(api.post).mock.calls;
    const body = calls[calls.length - 1]?.[1] as { lines?: { kind: string; amountCents: number }[] };
    expect(body.lines?.map((line) => line.kind)).toEqual(["smog", "discount"]);
    expect(body.lines?.[1].amountCents).toBe(-1000);
    cleanup();

    vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (String(url).includes("directory")) return { data: { data: [] } };
      return grid([{ ...pending, status: "complete", inspection_result: "pass" }]);
    });
    const closed = render(
      <Provider store={sessionStore("owner")}>
        <MemoryRouter>
          <InspectionsPage />
        </MemoryRouter>
      </Provider>,
    );
    await user.click((await closed.findAllByText("EDGE1"))[0]);
    expect(closed.queryByRole("button", { name: "Pass" })).toBeNull();
    cleanup();

    const viewer = render(
      <Provider store={sessionStore("viewer")}>
        <MemoryRouter>
          <InspectionsPage />
        </MemoryRouter>
      </Provider>,
    );
    await user.click((await viewer.findAllByText("EDGE1"))[0]);
    expect(viewer.queryByRole("button", { name: "Pass" })).toBeNull();
    expect(viewer.queryByRole("button", { name: "Take payment" })).toBeNull();
  });

  it("lets an owner approve a waiting discount and hides that action from a technician", async () => {
    await i18n.changeLanguage("en");
    const row = { id: 4, amount_cents: 5000, status: "draft", memo: "Smog", approval_status: "pending", created_at: "2026-10-28" };
    vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (String(url).includes("directory")) return { data: { data: [] } };
      return grid([row]);
    });
    vi.spyOn(api, "post").mockResolvedValue({ data: { ok: true } });
    const user = userEvent.setup();
    const owner = render(
      <Provider store={sessionStore("owner")}>
        <ReceiptsPage />
      </Provider>,
    );
    expect((await owner.findAllByText("Waiting for approval")).length).toBeGreaterThan(0);
    await user.click(owner.getAllByText("$50.00")[0]);
    const approve = owner.getByRole("button", { name: "Approve" });
    expect(approve).toBeDisabled();
    await user.type(owner.getByPlaceholderText("Reason"), "Courtesy");
    await user.click(approve);
    await waitFor(() => expect(vi.mocked(api.post)).toHaveBeenCalledWith("/api/admin/receipts/4/decision", { decision: "approved", reason: "Courtesy" }));
    cleanup();

    const tech = render(
      <Provider store={sessionStore("technician")}>
        <ReceiptsPage />
      </Provider>,
    );
    await user.click((await tech.findAllByText("$50.00"))[0]);
    expect(tech.queryByRole("button", { name: "Approve" })).toBeNull();
  });
});
