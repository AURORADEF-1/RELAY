import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { accessGroupIds } from "@/lib/access-groups";
import { getRelaySessionUserFromRequest } from "@/lib/security";

const LOCAL_ACCOUNT_DOMAIN = "mlp.local";

export async function POST(request: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anonKey || !serviceRoleKey) {
      throw new Error("User account creation is not configured.");
    }

    const actor = await getRelaySessionUserFromRequest(request);
    if (!actor?.id) {
      return NextResponse.json({ error: "Authentication is required." }, { status: 401 });
    }

    const userClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: request.headers.get("authorization") ?? "" } },
    });
    const { data: actorProfile, error: actorError } = await userClient
      .from("profiles")
      .select("role,access_group")
      .eq("id", actor.id)
      .maybeSingle();
    if (actorError) throw new Error(actorError.message);
    const isAdmin = actorProfile?.access_group === "admin"
      || (actorProfile?.access_group == null && actorProfile?.role === "admin");
    if (!isAdmin) {
      return NextResponse.json({ error: "Administrator access is required." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({})) as {
      username?: string;
      fullName?: string;
      password?: string;
      accessGroup?: string;
    };
    const username = body.username?.trim().toLowerCase() ?? "";
    const fullName = body.fullName?.trim() ?? "";
    const password = body.password ?? "";
    const accessGroup = body.accessGroup?.trim().toLowerCase() ?? "";

    if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username)) {
      return NextResponse.json({ error: "Use a valid username of at least 3 characters." }, { status: 400 });
    }
    if (!fullName) {
      return NextResponse.json({ error: "Enter the user's display name." }, { status: 400 });
    }
    if (password.length < 12 || password.length > 72) {
      return NextResponse.json({ error: "Use a password between 12 and 72 characters." }, { status: 400 });
    }
    if (!accessGroupIds.includes(accessGroup as (typeof accessGroupIds)[number])) {
      return NextResponse.json({ error: "Choose a valid access group." }, { status: 400 });
    }

    const email = `${username}@${LOCAL_ACCOUNT_DOMAIN}`;
    const adminClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (createError) throw new Error(createError.message);
    if (!created.user) throw new Error("The user account could not be created.");

    const { error: profileError } = await adminClient
      .from("profiles")
      .update({
        full_name: fullName,
        role: accessGroup === "admin" ? "admin" : "requester",
        interface_mode: accessGroup === "front_counter" ? "front_counter" : "standard",
        access_group: accessGroup,
        account_status: "active",
      })
      .eq("id", created.user.id);

    if (profileError) {
      await adminClient.auth.admin.deleteUser(created.user.id);
      throw new Error(profileError.message);
    }

    return NextResponse.json({
      ok: true,
      user: { id: created.user.id, username, fullName, accessGroup },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create the user account.";
    const duplicate = /already|registered|exists/i.test(message);
    return NextResponse.json(
      { error: duplicate ? "That username already has an account." : message },
      { status: duplicate ? 409 : 400 },
    );
  }
}
