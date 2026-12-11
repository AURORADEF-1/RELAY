import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { getRelaySessionUserFromRequest } from "@/lib/security";

export async function POST(request: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anonKey || !serviceRoleKey) throw new Error("Password management is not configured.");

    const actor = await getRelaySessionUserFromRequest(request);
    if (!actor?.id) return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
    const userClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: request.headers.get("authorization") ?? "" } },
    });
    const { data: actorProfile, error: profileError } = await userClient
      .from("profiles").select("role,access_group").eq("id", actor.id).maybeSingle();
    if (profileError) throw new Error(profileError.message);
    const isAdmin = actorProfile?.access_group === "admin"
      || (actorProfile?.access_group == null && actorProfile?.role === "admin");
    if (!isAdmin) return NextResponse.json({ error: "Administrator access is required." }, { status: 403 });

    const body = await request.json().catch(() => ({})) as { userId?: string; password?: string };
    const userId = body.userId?.trim();
    const password = body.password ?? "";
    if (!userId) return NextResponse.json({ error: "Choose a user account." }, { status: 400 });
    if (password.length < 12) return NextResponse.json({ error: "Use at least 12 characters." }, { status: 400 });
    if (password.length > 72) return NextResponse.json({ error: "Use no more than 72 characters." }, { status: 400 });

    const adminClient = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: targetProfile, error: targetError } = await adminClient
      .from("profiles").select("id").eq("id", userId).maybeSingle();
    if (targetError) throw new Error(targetError.message);
    if (!targetProfile) return NextResponse.json({ error: "User account not found." }, { status: 404 });

    const { error: updateError } = await adminClient.auth.admin.updateUserById(userId, { password });
    if (updateError) throw new Error(updateError.message);
    const { error: auditError } = await adminClient.from("admin_user_security_audit").insert({
      actor_id: actor.id, target_user_id: userId, action: "password_reset",
    });
    if (auditError) console.error("Unable to record password reset audit", auditError.message);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to update the password." }, { status: 400 });
  }
}
