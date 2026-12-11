import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { accessGroupIds } from "@/lib/access-groups";
import { getRelaySessionUserFromRequest } from "@/lib/security";

async function requireAdmin(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("User account management is not configured.");
  const actor = await getRelaySessionUserFromRequest(request);
  if (!actor?.id) return { error: NextResponse.json({ error: "Authentication is required." }, { status: 401 }) };
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: request.headers.get("authorization") ?? "" } } });
  const { data: actorProfile } = await supabase.from("profiles").select("role,access_group").eq("id", actor.id).maybeSingle();
  const isGroupAdmin = actorProfile?.access_group === "admin";
  const isUnassignedLegacyAdmin = actorProfile?.access_group == null && actorProfile?.role === "admin";
  if (!isGroupAdmin && !isUnassignedLegacyAdmin) return { error: NextResponse.json({ error: "Administrator access is required." }, { status: 403 }) };
  return { url, supabase };
}

export async function GET(request: NextRequest) {
  try {
    const access = await requireAdmin(request);
    if ("error" in access) return access.error;
    const { data: profiles, error: profilesError } = await access.supabase.rpc("admin_list_user_accounts_with_last_login");
    if (profilesError) throw new Error(profilesError.message);
    return NextResponse.json({ profiles: profiles ?? [] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load user accounts." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const access = await requireAdmin(request);
    if ("error" in access) return access.error;
    const body = await request.json().catch(() => ({})) as { userId?: string; email?: string; fullName?: string; role?: string; interfaceMode?: string; accessGroup?: string; accountStatus?: string };
    const email = body.email?.trim().toLowerCase() || null;
    const fullName = body.fullName?.trim() || null;
    const requestedRole = body.role?.trim().toLowerCase();
    const interfaceMode = body.interfaceMode?.trim().toLowerCase();
    const accessGroup = body.accessGroup?.trim().toLowerCase() || null;
    // Access group is the permission source of truth, but older RLS policies and
    // server routes still read profiles.role. Keep both fields synchronized so
    // an Admin assignment cannot render the Admin UI while returning requester data.
    const role = accessGroup
      ? accessGroup === "admin" ? "admin" : "requester"
      : requestedRole;
    const accountStatus = body.accountStatus?.trim().toLowerCase();
    if (!body.userId) return NextResponse.json({ error: "Choose a user account." }, { status: 400 });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    if (!role || !["admin", "requester", "customer", "user"].includes(role)) return NextResponse.json({ error: "Choose a valid account role." }, { status: 400 });
    if (!interfaceMode || !["standard", "front_counter"].includes(interfaceMode)) return NextResponse.json({ error: "Choose a valid interface mode." }, { status: 400 });
    if (accessGroup && !accessGroupIds.includes(accessGroup as (typeof accessGroupIds)[number])) return NextResponse.json({ error: "Choose a valid access group." }, { status: 400 });
    if (!accountStatus || !["active", "disabled"].includes(accountStatus)) return NextResponse.json({ error: "Choose a valid account status." }, { status: 400 });
    const { error } = await access.supabase.rpc("admin_update_user_account", {
      p_user_id: body.userId, p_full_name: fullName, p_email: email, p_role: role, p_interface_mode: interfaceMode,
    });
    if (error) throw new Error(error.message);
    if (accessGroup) {
      const { error: accessGroupError } = await access.supabase.rpc("set_profile_access_group", { p_user: body.userId, p_group: accessGroup });
      if (accessGroupError) throw new Error(accessGroupError.message);
    }
    const { error: statusError } = await access.supabase.rpc("admin_set_user_account_status", { p_user: body.userId, p_status: accountStatus });
    if (statusError) throw new Error(statusError.message);
    return NextResponse.json({ ok: true, email, fullName, role, interfaceMode, accessGroup, accountStatus });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save the email." }, { status: 400 });
  }
}
