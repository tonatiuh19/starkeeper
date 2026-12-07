import { render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResourcePage from "./ResourcePage";
import { store } from "@/store";
import { api } from "@/lib/api";
import i18n from "@/i18n";

describe("add modal and edit panel", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  afterEach(() => {
    document.body.style.pointerEvents = "";
  });

  it("opens an add modal and a row panel, and keeps a closed record locked", async () => {
    vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (String(url).includes("directory")) return { data: { data: [] } };
      return {
        data: {
          data: [{ id: 4, first_name: "Ada", last_name: "Lane", phone: "5550100141", email: "ada@example.test", status: "issued" }],
          pagination: { page: 1, pages: 1, total: 1, limit: 25 },
        },
      };
    });
    const user = userEvent.setup();
    const view = render(
      <Provider store={store}>
        <ResourcePage
          resource="customers"
          titleKey="pages.customers"
          defaultSort="createdAt"
          columns={[
            { key: "name", label: "Name", render: (row) => `${row.first_name} ${row.last_name}` },
            { key: "phone", label: "Phone" },
          ]}
          card={(row) => `${row.first_name} ${row.last_name}`}
          canEdit
          fields={[{ name: "firstName", labelKey: "fields.firstName" }]}
          edit={{
            fields: [{ name: "firstName", labelKey: "fields.firstName" }],
            values: (row) => ({ firstName: String(row.first_name) }),
            payload: (values) => values,
            locked: (row) => row.status === "issued",
          }}
        />
      </Provider>,
    );

    await user.click(await view.findByRole("button", { name: "Add" }));
    expect(view.getByRole("dialog")).toBeTruthy();
    expect(view.getByText("First name")).toBeTruthy();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());

    await user.click(view.getAllByText("Ada Lane")[0]);
    expect(view.getByRole("dialog")).toBeTruthy();
    expect(view.getByText("This record is closed. It cannot be changed.")).toBeTruthy();
    expect(view.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("shows the whole record without a save form when the list is view only", async () => {
    vi.spyOn(api, "get").mockImplementation(async (url) => {
      if (String(url).includes("directory")) return { data: { data: [] } };
      return {
        data: {
          data: [{ id: 2, plate: "6NPJ387", vin: "2T3BF4DV1BW085448" }],
          pagination: { page: 1, pages: 1, total: 1, limit: 25 },
        },
      };
    });
    const user = userEvent.setup();
    const view = render(
      <Provider store={store}>
        <ResourcePage
          resource="vehicles"
          titleKey="pages.vehicles"
          defaultSort="plate"
          columns={[{ key: "plate", label: "Plate" }]}
          card={(row) => String(row.plate)}
        />
      </Provider>,
    );

    expect(view.queryByRole("button", { name: "Add" })).toBeNull();
    await user.click(await view.findByRole("button", { name: "6NPJ387" }));
    expect(view.getByRole("dialog")).toBeTruthy();
    expect(view.getAllByText("6NPJ387").length).toBeGreaterThan(1);
    expect(view.queryByRole("button", { name: "Save" })).toBeNull();
  });
});
