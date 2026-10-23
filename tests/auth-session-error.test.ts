import { describe, expect, it } from "vitest";
import { isAuthSessionError, loginRedirectPath } from "@/lib/auth-session-error";

describe("authentication session errors", () => {
  it("recognises missing, expired and invalid Supabase sessions", () => {
    expect(isAuthSessionError(new Error("Auth session missing!"))).toBe(true);
    expect(isAuthSessionError({ status: 401, message: "Unauthorized" })).toBe(true);
    expect(isAuthSessionError({ code: "refresh_token_not_found" })).toBe(true);
    expect(isAuthSessionError(new Error("JWT expired"))).toBe(true);
  });

  it("does not redirect configuration or network failures as signed-out sessions", () => {
    expect(isAuthSessionError(new Error("Failed to fetch"))).toBe(false);
    expect(isAuthSessionError(new Error("Supabase environment variables are not configured."))).toBe(false);
  });

  it("preserves the requested app route when returning to login", () => {
    expect(loginRedirectPath("/fleet/map?machine=123", "expired"))
      .toBe("/login?next=%2Ffleet%2Fmap%3Fmachine%3D123&reason=expired");
  });
});
