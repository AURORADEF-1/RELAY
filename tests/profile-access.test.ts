import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clearCurrentUserWithRoleCache,
  getAccessLevel,
  getCurrentUserWithRole,
  isEffectiveAdminForPreview,
} from "@/lib/profile-access";

describe("RELAY profile access", () => {
  beforeEach(() => {
    clearCurrentUserWithRoleCache();
  });

  it("does not infer administrator access from an email address", () => {
    expect(
      getAccessLevel(
        { email: "relay.v25.admin@mlpparts.co.uk" } as never,
        { role: "requester", interface_mode: "standard" },
      ),
    ).toBe("user");
    expect(
      getAccessLevel(
        { email: "ordinary@example.test" } as never,
        { role: "admin", interface_mode: "standard" },
      ),
    ).toBe("admin");
  });

  it("hides administrator-only content while previewing another access group", () => {
    expect(isEffectiveAdminForPreview(true, "admin")).toBe(true);
    expect(isEffectiveAdminForPreview(true, null)).toBe(true);
    expect(isEffectiveAdminForPreview(true, "fitter")).toBe(false);
    expect(isEffectiveAdminForPreview(true, "workshop")).toBe(false);
    expect(isEffectiveAdminForPreview(false, "admin")).toBe(false);
  });

  it("coalesces simultaneous fresh identity lookups", async () => {
    const getUser = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return {
        data: {
          user: {
            id: "user-1",
            email: "operator.user@mlp.local",
          },
        },
        error: null,
      };
    });
    const maybeSingle = vi.fn(async () => ({
      data: {
        role: "user",
        full_name: "Operator",
        interface_mode: "standard",
      },
      error: null,
    }));
    const supabase = {
      auth: { getUser },
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle })),
        })),
      })),
    } as unknown as SupabaseClient;

    const [first, second] = await Promise.all([
      getCurrentUserWithRole(supabase, { forceFresh: true }),
      getCurrentUserWithRole(supabase, { forceFresh: true }),
    ]);

    expect(getUser).toHaveBeenCalledTimes(1);
    expect(maybeSingle).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(first.user?.id).toBe("user-1");
  });

  it("uses the assigned access group over conflicting legacy role and interface flags", async () => {
    const getUser = vi.fn(async () => ({ data: { user: { id: "user-2" } }, error: null }));
    const maybeSingle = vi.fn(async () => ({
      data: { role: "admin", full_name: "Workshop user", interface_mode: "front_counter", access_group: "workshop" },
      error: null,
    }));
    const supabase = {
      auth: { getUser },
      from: vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) })) })),
    } as unknown as SupabaseClient;

    const result = await getCurrentUserWithRole(supabase, { forceFresh: true });
    expect(result.accessGroup).toBe("workshop");
    expect(result.isAdmin).toBe(false);
    expect(result.isFrontCounter).toBe(false);
  });
});
