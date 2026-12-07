import { act, cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import TabletLock, { requestTabletLock } from "./TabletLock";
import { store } from "@/store";
import { api, consoleLock } from "@/lib/api";
import i18n from "@/i18n";

describe("tablet lock", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("covers the console after the idle time and shows only the shop and the clock", async () => {
    await i18n.changeLanguage("en");
    vi.useFakeTimers();
    const view = render(
      <Provider store={store}>
        <TabletLock shopName="Pomona" timeZone="America/Los_Angeles" minutes={1} />
      </Provider>,
    );
    expect(view.queryByRole("dialog")).toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(view.getByRole("dialog", { name: "Enter a PIN" })).toBeTruthy();
    expect(view.getByText("Pomona")).toBeTruthy();
    expect(view.getByText("A PIN signs in as that person. The owner PIN opens the full menu.")).toBeTruthy();
    expect(view.container.textContent).not.toContain("tablet");
    expect(view.container.textContent).not.toContain("VIN");
  });

  it("stays open when the signed-in person has no PIN", async () => {
    vi.useFakeTimers();
    const view = render(
      <Provider store={store}>
        <TabletLock shopName="Pomona" timeZone="America/Los_Angeles" minutes={1} canLock={false} />
      </Provider>,
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(view.queryByRole("dialog")).toBeNull();
  });

  it("keeps the PIN screen up after a refresh and in another tab", async () => {
    await i18n.changeLanguage("en");
    consoleLock.arm();
    const first = render(
      <Provider store={store}>
        <TabletLock shopName="Highland" timeZone="America/Los_Angeles" minutes={5} canLock={false} />
      </Provider>,
    );
    expect(first.getByRole("dialog", { name: "Enter a PIN" })).toBeTruthy();
    expect(first.queryByText("Staff")).toBeNull();
    first.unmount();

    const second = render(
      <Provider store={store}>
        <TabletLock shopName="Highland" timeZone="America/Los_Angeles" minutes={5} canLock={false} />
      </Provider>,
    );
    expect(second.getByRole("dialog", { name: "Enter a PIN" })).toBeTruthy();
    second.unmount();
    consoleLock.clear();

    const third = render(
      <Provider store={store}>
        <TabletLock shopName="Highland" timeZone="America/Los_Angeles" minutes={5} canLock />
      </Provider>,
    );
    expect(third.queryByRole("dialog")).toBeNull();
    act(() => requestTabletLock());
    expect(third.getByRole("dialog", { name: "Enter a PIN" })).toBeTruthy();
    third.unmount();
    const refreshed = render(
      <Provider store={store}>
        <TabletLock shopName="Highland" timeZone="America/Los_Angeles" minutes={5} canLock={false} />
      </Provider>,
    );
    expect(refreshed.getByRole("dialog", { name: "Enter a PIN" })).toBeTruthy();

    vi.spyOn(api, "post").mockResolvedValue({
      data: { pinToken: "pin-token", firstName: "Sam", lastName: "Tech", role: "technician", userId: 9 },
    });
    const user = userEvent.setup();
    await user.click(refreshed.getByRole("button", { name: "1" }));
    await user.click(refreshed.getByRole("button", { name: "9" }));
    await user.click(refreshed.getByRole("button", { name: "9" }));
    await user.click(refreshed.getByRole("button", { name: "3" }));
    await user.click(refreshed.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(refreshed.queryByRole("dialog")).toBeNull());
    expect(consoleLock.snapshot()).toBe(false);
  });

  it("locks a second tab when this one is locked", async () => {
    await i18n.changeLanguage("en");
    const view = render(
      <Provider store={store}>
        <TabletLock shopName="Highland" timeZone="America/Los_Angeles" minutes={5} canLock />
      </Provider>,
    );
    expect(view.queryByRole("dialog")).toBeNull();
    act(() => {
      localStorage.setItem("sk_console_lock", "1");
      window.dispatchEvent(new StorageEvent("storage", { key: "sk_console_lock", newValue: "1" }));
    });
    expect(view.getByRole("dialog", { name: "Enter a PIN" })).toBeTruthy();
  });
});
