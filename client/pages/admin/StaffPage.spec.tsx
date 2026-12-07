import { configureStore } from "@reduxjs/toolkit";
import { render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffPage } from "./lists";
import authReducer from "@/store/slices/authSlice";
import recordsReducer from "@/store/slices/recordsSlice";
import stationReducer from "@/store/slices/stationSlice";
import { api } from "@/lib/api";
import i18n from "@/i18n";

function staffStore() {
  return configureStore({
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
    },
  });
}

describe("staff counter PIN", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  it("keeps the saved PIN in the panel and can hide it", async () => {
    vi.spyOn(api, "get").mockImplementation(async (url) => {
      const path = String(url);
      if (path.includes("directory")) return { data: { data: [] } };
      if (path.includes("settings")) return { data: { tenant: {}, settings: {}, selfPinSet: true } };
      return {
        data: {
          data: [{ id: 7, first_name: "Alex", last_name: "Gomez", email: "alex@disruptinglabs.com", role: "owner" }],
          pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
        },
      };
    });
    vi.spyOn(api, "post").mockResolvedValue({ data: { ok: true } });
    const user = userEvent.setup();
    const view = render(
      <Provider store={staffStore()}>
        <StaffPage />
      </Provider>,
    );
    await user.click(await view.findByText("Alex Gomez"));
    const input = view.getByPlaceholderText("PIN");
    await user.type(input, "1993");
    await user.click(view.getByRole("button", { name: "Save PIN" }));
    await waitFor(() => expect(view.getByText("PIN saved.")).toBeTruthy());
    const saved = view.getByPlaceholderText("PIN");
    expect(saved).toHaveProperty("value", "1993");
    await user.click(view.getByRole("button", { name: "Hide PIN" }));
    expect(saved).toHaveProperty("type", "password");
    expect(saved).toHaveProperty("value", "1993");
  });
});
