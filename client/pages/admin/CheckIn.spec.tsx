import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { describe, expect, it } from "vitest";
import CheckIn from "./CheckIn";
import { store } from "@/store";
import i18n from "@/i18n";
import { pinStorage } from "@/lib/api";

describe("check-in form", () => {
  it("shows the plate error instead of failing silently", async () => {
    await i18n.changeLanguage("en");
    pinStorage.write("test-pin", "Ada Counter");
    const user = userEvent.setup();
    const { container, getByRole } = render(
      <Provider store={store}>
        <CheckIn />
      </Provider>,
    );
    await user.click(getByRole("button", { name: "Continue" }));
    expect(container.textContent).toContain("Use 2 to 8 letters or numbers.");
    pinStorage.clear();
  });
});