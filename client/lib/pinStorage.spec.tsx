import { render, cleanup, waitFor } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { pinStorage } from "./api";

function PinRole() {
  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  return <p>{pin?.role || "none"}</p>;
}

describe("PIN session", () => {
  afterEach(() => {
    pinStorage.clear();
    cleanup();
  });

  it("keeps one snapshot so a PIN can update the screen", async () => {
    pinStorage.write("pin-token", "Sam Tech", "technician", "9");
    const first = pinStorage.snapshot();
    expect(pinStorage.snapshot()).toBe(first);
    const view = render(<PinRole />);
    expect(view.getByText("technician")).toBeTruthy();
    pinStorage.write("owner-token", "Alex Gomez", "owner", "1");
    await waitFor(() => expect(view.getByText("owner")).toBeTruthy());
  });
});
