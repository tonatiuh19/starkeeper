import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import WarnDialog from "./warn-dialog";
import i18n from "@/i18n";

describe("warning modal", () => {
  it("confirms an irreversible step and shows the busy state", async () => {
    await i18n.changeLanguage("en");
    const onConfirm = vi.fn();
    const view = render(
      <WarnDialog open title="Abort this test?" body="This stops the test." busy onCancel={() => undefined} onConfirm={onConfirm} />,
    );
    expect(view.getByRole("heading", { name: "Abort this test?" })).toBeTruthy();
    const confirm = view.getByRole("button", { name: "Saving..." });
    expect(confirm).toBeDisabled();
    expect(view.getByTestId("button-loading")).toBeTruthy();
    await userEvent.setup().click(view.getByRole("button", { name: "Cancel" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});