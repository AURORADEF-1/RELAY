import { describe, expect, it } from "vitest";
import {
  defaultAppearanceForAccessGroup,
  isRelayColorScheme,
} from "@/lib/color-schemes";

describe("account colour schemes", () => {
  it("defaults fitter accounts to Slate Dark", () => {
    expect(defaultAppearanceForAccessGroup("fitter")).toEqual({
      theme: "dark",
      colorScheme: "slate",
    });
  });

  it("keeps the standard Ocean Dark default for other account groups", () => {
    expect(defaultAppearanceForAccessGroup("transport")).toEqual({
      theme: "dark",
      colorScheme: "ocean",
    });
  });

  it("recognises the neutral Grey scheme", () => {
    expect(isRelayColorScheme("grey")).toBe(true);
  });
});
