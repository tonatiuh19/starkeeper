import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { PinField } from "./pin-field";
import i18n from "@/i18n";

function Harness() {
  const [value, setValue] = useState("");
  return <PinField value={value} onChange={setValue} placeholder="PIN" />;
}

describe("PIN field", () => {
  it("keeps the digits and lets the eye hide them", async () => {
    await i18n.changeLanguage("en");
    const user = userEvent.setup();
    const view = render(<Harness />);
    const input = view.getByPlaceholderText("PIN");
    await user.type(input, "1993");
    expect(input).toHaveProperty("value", "1993");
    expect(input).toHaveProperty("type", "text");
    await user.click(view.getByRole("button", { name: "Hide PIN" }));
    expect(input).toHaveProperty("type", "password");
    expect(input).toHaveProperty("value", "1993");
    await user.click(view.getByRole("button", { name: "Show PIN" }));
    expect(input).toHaveProperty("type", "text");
  });

  it("shows 4 to 6 digits and fills a mark for each digit", async () => {
    await i18n.changeLanguage("en");
    const user = userEvent.setup();
    const view = render(<Harness />);
    const input = view.getByPlaceholderText("PIN");
    expect(view.getByText("4 to 6 digits")).toBeTruthy();
    await user.type(input, "19ab93");
    expect(input).toHaveProperty("value", "1993");
    expect(view.container.querySelectorAll(".field-hint-marks i.is-on")).toHaveLength(4);
    expect(view.container.querySelectorAll(".field-hint-marks i")).toHaveLength(6);
    await user.clear(input);
    await user.type(input, "1234567");
    expect(input).toHaveProperty("value", "123456");
    expect(view.container.querySelectorAll(".field-hint-marks i.is-on")).toHaveLength(6);
  });
});
