import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Login from "./Login";
import { api } from "@/lib/api";
import i18n from "@/i18n";
import { store } from "@/store";
import { logout } from "@/store/slices/authSlice";

function badCode() {
  const error = new axios.AxiosError("Request failed");
  error.response = {
    data: { error: "That code is not valid." },
    status: 400,
    statusText: "Bad Request",
    headers: {},
    config: { headers: axios.AxiosHeaders.from({}) },
  };
  return error;
}

describe("sign-in code squares", () => {
  afterEach(() => {
    cleanup();
    store.dispatch(logout());
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("pastes six digits, submits them, and tells the reader to check spam", async () => {
    await i18n.changeLanguage("en");
    const post = vi.spyOn(api, "post").mockImplementation(async (url) => {
      if (String(url).includes("verify")) throw badCode();
      return { data: { ok: true } };
    });
    const user = userEvent.setup();
    const { getByLabelText, getByRole, getByText } = render(
      <Provider store={store}>
        <MemoryRouter>
          <Login />
        </MemoryRouter>
      </Provider>,
    );

    await user.type(getByLabelText("Work email"), "alex@example.test");
    await user.click(getByRole("button", { name: "Email me a code" }));

    expect(getByText("Check your spam folder if it is not in your inbox.")).toBeTruthy();
    expect(getByRole("button", { name: "Resend code in 5:00" }).hasAttribute("disabled")).toBe(true);
    await user.click(getByLabelText("Digit 1"));
    await user.paste("48-2913 extra");

    expect(post).toHaveBeenCalledWith("/api/auth/otp/verify", {
      email: "alex@example.test",
      code: "482913",
    });
    expect((getByLabelText("Digit 1") as HTMLInputElement).value).toBe("4");
    expect((getByLabelText("Digit 6") as HTMLInputElement).value).toBe("3");
  });

  it("keeps the send button disabled and shows a loading mark while the code is going out", async () => {
    await i18n.changeLanguage("en");
    let release: (value: { data: { ok: true } }) => void = () => undefined;
    vi.spyOn(api, "post").mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const user = userEvent.setup();
    const { getByLabelText, getByRole, getByTestId } = render(
      <Provider store={store}>
        <MemoryRouter>
          <Login />
        </MemoryRouter>
      </Provider>,
    );

    await user.type(getByLabelText("Work email"), "wait@example.test");
    await user.click(getByRole("button", { name: "Email me a code" }));

    const busy = getByRole("button", { name: "Sending..." });
    expect(busy.hasAttribute("disabled")).toBe(true);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect(busy.contains(getByTestId("button-loading"))).toBe(true);

    release({ data: { ok: true } });
    await waitFor(() => {
      expect(getByRole("button", { name: "Resend code in 5:00" })).toBeTruthy();
    });
  });
});
