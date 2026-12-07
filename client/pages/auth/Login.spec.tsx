import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Login from "./Login";
import { store } from "@/store";
import i18n from "@/i18n";

describe("login layout", () => {
  it("uses two full-height columns and hides the story column on small screens", async () => {
    await i18n.changeLanguage("en");
    const { container } = render(
      <Provider store={store}>
        <MemoryRouter>
          <Login />
        </MemoryRouter>
      </Provider>,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("h-[100dvh]");
    expect(root.className).toContain("max-w-[100vw]");
    expect(container.querySelector(".lg\\:flex")).toBeTruthy();
    expect(container.querySelector(".hidden.lg\\:flex, .hidden")).toBeTruthy();
    expect(root.querySelector("h1")?.textContent).toMatch(/sign in to the station/i);
    expect(container.querySelector("video")).toBeNull();
  });

  it("plays the bay video only on a large screen that allows motion", async () => {
    await i18n.changeLanguage("en");
    const original = window.matchMedia;
    window.matchMedia = (query: string) =>
      ({
        matches: query.includes("min-width: 1024px"),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
      }) as MediaQueryList;
    try {
      const { container } = render(
        <Provider store={store}>
          <MemoryRouter>
            <Login />
          </MemoryRouter>
        </Provider>,
      );
      const video = container.querySelector("video");
      expect(video?.querySelector("source")?.getAttribute("src")).toBe("/login-bay.mp4");
      expect(video?.closest(".lg\\:flex")).toBeTruthy();
    } finally {
      window.matchMedia = original;
    }
  });
});
