import { configureStore } from "@reduxjs/toolkit";
import { afterEach, describe, expect, it, vi } from "vitest";
import authReducer, { fetchMe } from "@/store/slices/authSlice";
import { api, consoleLock } from "@/lib/api";

describe("console lock", () => {
  afterEach(() => {
    consoleLock.clear();
    vi.restoreAllMocks();
  });

  it("keeps the PIN screen when the login is locked on the server", async () => {
    vi.spyOn(api, "get").mockResolvedValue({
      data: {
        consoleLocked: true,
        user: {
          id: 1,
          email: "person@example.test",
          firstName: "Test",
          lastName: "User",
          platformRole: null,
          role: "owner",
          tenantId: 1,
          tenantSlug: "highland",
          tenantName: "Highland",
          memberships: [],
        },
      },
    });
    const store = configureStore({ reducer: { auth: authReducer } });
    await store.dispatch(fetchMe());
    expect(consoleLock.snapshot()).toBe(true);
  });
});
