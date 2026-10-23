import { describe, expect, it } from "vitest";
import { loginEmailForIdentifier } from "@/lib/auth-identifier";

describe("login identity", () => {
  it("maps a username to the internal account email", () => {
    expect(loginEmailForIdentifier(" CraigW.User ")).toBe("craigw.user@mlp.local");
  });

  it("preserves full email logins", () => {
    expect(loginEmailForIdentifier(" Person@Company.co.uk ")).toBe("person@company.co.uk");
  });

  it("does not manufacture an address for an empty value", () => {
    expect(loginEmailForIdentifier("   ")).toBe("");
  });
});
