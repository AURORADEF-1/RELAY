"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { accessGroupIds, accessGroupLabels } from "@/lib/access-groups";
import { getSupabaseAccessToken } from "@/lib/supabase";

type Profile = { id: string; username: string | null; full_name: string | null; role: string | null; email: string | null; interface_mode: string | null; access_group: string | null; account_status: string | null; last_sign_in_at: string | null };
type Draft = { fullName: string; email: string; role: string; interfaceMode: string; accessGroup: string; accountStatus: "active" | "disabled" };
type PasswordDraft = { password: string; confirmation: string };
type CreateDraft = { username: string; fullName: string; password: string; accessGroup: string };
type SortKey = "username" | "fullName" | "accessGroup" | "lastLogin";

const sortOptions: { key: SortKey; label: string }[] = [
  { key: "username", label: "Username" },
  { key: "fullName", label: "Display Name" },
  { key: "accessGroup", label: "Access Group" },
  { key: "lastLogin", label: "Last Login" },
];

export function AdminUserEmailPanel() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [passwordDrafts, setPasswordDrafts] = useState<Record<string, PasswordDraft>>({});
  const [passwordUserId, setPasswordUserId] = useState<string | null>(null);
  const [createDraft, setCreateDraft] = useState<CreateDraft>({ username: "", fullName: "", password: "", accessGroup: "fitter" });
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("fullName");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const load = useCallback(async () => {
    try {
      const token = await getSupabaseAccessToken();
      const response = await fetch("/api/admin/user-emails", { headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json() as { profiles?: Profile[]; error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to load user accounts.");
      const rows = result.profiles ?? []; setProfiles(rows); setDrafts(Object.fromEntries(rows.map((row) => [row.id, { fullName: row.full_name ?? "", email: row.email ?? "", role: row.role ?? "requester", interfaceMode: row.interface_mode ?? "standard", accessGroup: accessGroupIds.includes(row.access_group as (typeof accessGroupIds)[number]) ? row.access_group ?? "" : "", accountStatus: row.account_status === "disabled" ? "disabled" : "active" }])));
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to load user accounts."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const sortedProfiles = useMemo(() => [...profiles].sort((left, right) => {
    if (sortKey === "lastLogin") {
      const leftTime = left.last_sign_in_at ? new Date(left.last_sign_in_at).getTime() : 0;
      const rightTime = right.last_sign_in_at ? new Date(right.last_sign_in_at).getTime() : 0;
      return (leftTime - rightTime) * (sortDirection === "asc" ? 1 : -1);
    }
    const leftDraft = drafts[left.id];
    const rightDraft = drafts[right.id];
    const leftValue = sortKey === "username" ? left.username ?? "" : leftDraft?.[sortKey] ?? "";
    const rightValue = sortKey === "username" ? right.username ?? "" : rightDraft?.[sortKey] ?? "";
    return leftValue.localeCompare(rightValue, "en-GB", { sensitivity: "base", numeric: true }) * (sortDirection === "asc" ? 1 : -1);
  }), [drafts, profiles, sortDirection, sortKey]);

  function changeSort(nextKey: SortKey) {
    if (nextKey === sortKey) setSortDirection((current) => current === "asc" ? "desc" : "asc");
    else { setSortKey(nextKey); setSortDirection("asc"); }
  }

  async function createUser() {
    setCreating(true); setNotice("");
    try {
      const token = await getSupabaseAccessToken();
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(createDraft),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to create the user account.");
      setCreateDraft({ username: "", fullName: "", password: "", accessGroup: "fitter" });
      setNotice("User Account Created.");
      await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to create the user account."); }
    finally { setCreating(false); }
  }

  async function save(userId: string) {
    setSaving(userId); setNotice("");
    try {
      const token = await getSupabaseAccessToken();
      const response = await fetch("/api/admin/user-emails", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ userId, ...drafts[userId] }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to save the email.");
      setNotice("User Account Updated."); await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to save the email."); }
    finally { setSaving(null); }
  }

  async function setPassword(userId: string) {
    const draft = passwordDrafts[userId] ?? { password: "", confirmation: "" };
    if (draft.password.length < 12) { setNotice("Password Must Be At Least 12 Characters."); return; }
    if (draft.password !== draft.confirmation) { setNotice("Password Confirmation Does Not Match."); return; }
    setPasswordUserId(userId); setNotice("");
    try {
      const token = await getSupabaseAccessToken();
      const response = await fetch("/api/admin/user-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userId, password: draft.password }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable To Update The Password.");
      setPasswordDrafts((current) => ({ ...current, [userId]: { password: "", confirmation: "" } }));
      setNotice("Password Updated.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable To Update The Password."); }
    finally { setPasswordUserId(null); }
  }

  return <section className="aurora-section admin-control-panel">
    <div className="aurora-kicker">Account directory</div><h2 className="mt-4 aurora-heading">Users &amp; Access</h2>
    <p className="mt-3 aurora-copy">View every AssetCare+ account and maintain its display name, contact email and access group. The access group is the source of truth for permissions and interface access.</p>
    {notice ? <div className="mt-5 aurora-alert">{notice}</div> : null}
    <details className="admin-user-password-panel mt-5">
      <summary>Create New User</summary>
      <p>Create a username-based AssetCare+ login. Passwords must contain at least 12 characters.</p>
      <div className="admin-user-password-grid">
        <label>Username<input autoComplete="off" value={createDraft.username} onChange={(event) => setCreateDraft((current) => ({ ...current, username: event.target.value }))} placeholder="name.user" className="aurora-input" /></label>
        <label>Display Name<input autoComplete="off" value={createDraft.fullName} onChange={(event) => setCreateDraft((current) => ({ ...current, fullName: event.target.value }))} placeholder="Full name" className="aurora-input" /></label>
        <label>Temporary Password<input type="password" autoComplete="new-password" value={createDraft.password} onChange={(event) => setCreateDraft((current) => ({ ...current, password: event.target.value }))} className="aurora-input" /></label>
        <label>Access Group<select value={createDraft.accessGroup} onChange={(event) => setCreateDraft((current) => ({ ...current, accessGroup: event.target.value }))} className="aurora-select">{accessGroupIds.map((group) => <option key={group} value={group}>{accessGroupLabels[group]}</option>)}</select></label>
        <button type="button" onClick={() => void createUser()} disabled={creating} className="aurora-button-primary disabled:opacity-60">{creating ? "Creating…" : "Create User"}</button>
      </div>
    </details>
    <div className="admin-user-sort-bar" aria-label="Sort user accounts"><span>Sort by</span>{sortOptions.map((option) => <button key={option.key} type="button" onClick={() => changeSort(option.key)} className={sortKey === option.key ? "is-active" : ""} aria-pressed={sortKey === option.key}>{option.label}{sortKey === option.key ? <b aria-hidden="true">{sortDirection === "asc" ? "↑" : "↓"}</b> : null}</button>)}</div>
    <div className="mt-3 grid gap-3">{sortedProfiles.map((profile) => <div key={profile.id} className="admin-control-list-row rounded-[1.25rem] border border-[color:var(--border)] bg-[color:var(--background-panel-strong)] p-4">
      <div className="admin-user-account-grid"><div className="admin-user-readonly"><span>Username</span><strong>{profile.username || "Unavailable"}</strong></div>
      <label>Display Name<input value={drafts[profile.id]?.fullName ?? ""} onChange={(e) => setDrafts({ ...drafts, [profile.id]: { ...drafts[profile.id], fullName: e.target.value } })} className="aurora-input" /></label>
      <label>Contact Email<input type="email" value={drafts[profile.id]?.email ?? ""} onChange={(e) => setDrafts({ ...drafts, [profile.id]: { ...drafts[profile.id], email: e.target.value } })} placeholder="name@company.co.uk" className="aurora-input" /></label>
      <label>Access Group<select value={drafts[profile.id]?.accessGroup ?? ""} onChange={(e) => setDrafts({ ...drafts, [profile.id]: { ...drafts[profile.id], accessGroup: e.target.value } })} className="aurora-select"><option value="">Legacy Access (Unassigned)</option>{accessGroupIds.map((group) => <option key={group} value={group}>{accessGroupLabels[group]}</option>)}</select></label>
      <label>Account Status<select value={drafts[profile.id]?.accountStatus ?? "active"} onChange={(e) => setDrafts({ ...drafts, [profile.id]: { ...drafts[profile.id], accountStatus: e.target.value as "active" | "disabled" } })} className="aurora-select"><option value="active">Active</option><option value="disabled">Disabled</option></select></label>
      <div className="admin-user-readonly"><span>Last Login</span><strong>{formatLastLogin(profile.last_sign_in_at)}</strong></div>
      <button onClick={() => void save(profile.id)} disabled={saving === profile.id} className="aurora-button-primary disabled:opacity-60">{saving === profile.id ? "Saving…" : "Save Changes"}</button></div>
      <details className="admin-user-password-panel">
        <summary>Set New Password</summary>
        <p>Existing passwords cannot be viewed. Set a replacement of at least 12 characters.</p>
        <div className="admin-user-password-grid">
          <label>New Password<input type="password" autoComplete="new-password" value={passwordDrafts[profile.id]?.password ?? ""} onChange={(event) => setPasswordDrafts((current) => ({ ...current, [profile.id]: { password: event.target.value, confirmation: current[profile.id]?.confirmation ?? "" } }))} className="aurora-input" /></label>
          <label>Confirm Password<input type="password" autoComplete="new-password" value={passwordDrafts[profile.id]?.confirmation ?? ""} onChange={(event) => setPasswordDrafts((current) => ({ ...current, [profile.id]: { password: current[profile.id]?.password ?? "", confirmation: event.target.value } }))} className="aurora-input" /></label>
          <button type="button" onClick={() => void setPassword(profile.id)} disabled={passwordUserId === profile.id} className="aurora-button-primary disabled:opacity-60">{passwordUserId === profile.id ? "Updating…" : "Update Password"}</button>
        </div>
      </details>
    </div>)}</div>
  </section>;
}

function formatLastLogin(value: string | null) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
