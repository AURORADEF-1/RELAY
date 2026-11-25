"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NotificationBadge } from "@/components/notification-badge";
import { useNotifications } from "@/components/notification-provider";
import { LogoutButton } from "@/components/logout-button";
import { RelayLogo } from "@/components/relay-logo";
import { RoleAwareRequestsLink } from "@/components/role-aware-requests-link";
import { getCurrentUserWithRole } from "@/lib/profile-access";
import { accessGroupHome } from "@/lib/access-groups";
import { activeTicketStatuses } from "@/lib/statuses";
import {
  compareTicketsByPriority,
  isUrgentTicket,
  shouldRetryWithoutUrgentFields,
} from "@/lib/ticket-urgency";
import { getSupabaseClient } from "@/lib/supabase";

type HomepageUpdate = {
  id: string;
  job_number: string | null;
  request_summary: string | null;
  request_details: string | null;
  status: string | null;
  updated_at: string | null;
  created_at?: string | null;
  is_urgent?: boolean | null;
};

type HomepageTicket = HomepageUpdate & {
  assigned_to: string | null;
  requester_name: string | null;
  urgent_flagged_at?: string | null;
  urgent_reminder_dismissed_at?: string | null;
};

const mockUpdates: HomepageUpdate[] = [
  {
    id: "mock-1",
    job_number: "1191",
    request_summary: "Engine harness",
    request_details: null,
    status: "ORDERED",
    updated_at: new Date(Date.now() - 1000 * 60 * 24).toISOString(),
  },
  {
    id: "mock-2",
    job_number: "2044",
    request_summary: "Hydraulic fitting set",
    request_details: null,
    status: "READY",
    updated_at: new Date(Date.now() - 1000 * 60 * 58).toISOString(),
  },
  {
    id: "mock-3",
    job_number: "3187",
    request_summary: "Cooling fan assembly",
    request_details: null,
    status: "QUERY",
    updated_at: new Date(Date.now() - 1000 * 60 * 132).toISOString(),
  },
];

export default function Home() {
  const router = useRouter();
  const { adminBadgeCount, isAdmin, taskUnreadCount } = useNotifications();
  const [updates, setUpdates] = useState<HomepageUpdate[]>(mockUpdates);
  const [updatesMode, setUpdatesMode] = useState<"live" | "mock">("mock");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserIsAdmin, setCurrentUserIsAdmin] = useState(false);
  const [searchTickets, setSearchTickets] = useState<HomepageTicket[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<{
    title: string;
    detail: string;
    status?: string | null;
  } | null>(null);
  const [isSearchLoading, setIsSearchLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadHomepageUpdates() {
      const supabase = getSupabaseClient();

      if (!supabase) {
        return;
      }

      const { user, isAdmin, profile, accessGroup } = await getCurrentUserWithRole(supabase);

      if (!isMounted) {
        return;
      }

      if (!user) {
        setIsLoggedIn(false);
        setCurrentUserId(null);
        setCurrentUserIsAdmin(false);
        return;
      }

      if (accessGroup) {
        router.replace(accessGroupHome(accessGroup));
        return;
      }

      router.replace(isAdmin ? "/console" : "/requests");

      const query = supabase
        .from("tickets")
        .select(
          "id, job_number, request_summary, request_details, status, updated_at, created_at, assigned_to, requester_name, visible_to_user_id, is_urgent, urgent_flagged_at, urgent_reminder_dismissed_at",
        )
        .in("status", activeTicketStatuses)
        .limit(isAdmin ? 8 : 5);

      const scopedQuery = isAdmin
        ? query
        : query.or(`user_id.eq.${user.id},visible_to_user_id.eq.${user.id}`);

      let data: unknown[] | null = null;
      let error: { message?: string } | null = null;
      ({ data, error } = await scopedQuery);

      if (error && shouldRetryWithoutUrgentFields(error)) {
        const fallbackQuery = supabase
          .from("tickets")
          .select(
            "id, job_number, request_summary, request_details, status, updated_at, created_at, assigned_to, requester_name, visible_to_user_id",
          )
          .in("status", activeTicketStatuses)
          .limit(isAdmin ? 8 : 5);

        const fallbackScopedQuery = isAdmin
          ? fallbackQuery
          : fallbackQuery.or(`user_id.eq.${user.id},visible_to_user_id.eq.${user.id}`);

        ({ data, error } = await fallbackScopedQuery);
      }

      if (!isMounted) {
        return;
      }

      setIsLoggedIn(true);
      setCurrentUserId(user.id);
      setCurrentUserIsAdmin(isAdmin);
      setDisplayName(resolveDisplayName(profile?.display_name, user.email));

      if (!error && data && data.length > 0) {
        const tickets = [...(data as HomepageTicket[])].sort(compareTicketsByPriority);
        setUpdates(tickets);
        setSearchTickets(tickets);
        setUpdatesMode("live");
      }
    }

    loadHomepageUpdates();

    return () => {
      isMounted = false;
    };
  }, [router]);

  async function handleQuickSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const localResult = resolveQuickSearch(searchQuery, searchTickets);
    const normalizedQuery = searchQuery.trim().toLowerCase();

    if (!normalizedQuery) {
      setSearchResult(localResult);
      return;
    }

    const supabase = getSupabaseClient();

    if (!supabase || !isLoggedIn) {
      setSearchResult(localResult);
      return;
    }

    setIsSearchLoading(true);

    try {
      if (!currentUserIsAdmin && !currentUserId) {
        setSearchResult(localResult);
        return;
      }

      const jobNumberMatch = normalizedQuery.match(/[a-z0-9-]{3,}/);
      const query = supabase
        .from("tickets")
        .select(
          "id, job_number, request_summary, request_details, status, updated_at, created_at, assigned_to, requester_name, visible_to_user_id, is_urgent, urgent_flagged_at, urgent_reminder_dismissed_at",
        )
        .in("status", activeTicketStatuses)
        .limit(25);

      const scopedQuery = currentUserIsAdmin
        ? query
        : query.or(`user_id.eq.${currentUserId ?? ""},visible_to_user_id.eq.${currentUserId ?? ""}`);
      const searchTerms = Array.from(
        new Set(
          [
            normalizedQuery,
            ...normalizedQuery.split(/\s+/).filter((term) => term.length >= 3),
            jobNumberMatch?.[0] ?? "",
          ].filter(Boolean),
        ),
      );
      const searchFilter = searchTerms
        .map((term) => {
          const escaped = term.replaceAll(",", " ").replaceAll("%", "");
          return [
            `job_number.ilike.%${escaped}%`,
            `request_summary.ilike.%${escaped}%`,
            `request_details.ilike.%${escaped}%`,
            `assigned_to.ilike.%${escaped}%`,
          ].join(",");
        })
        .join(",");

      let data: unknown[] | null = null;
      let error: { message?: string } | null = null;
      ({ data, error } = searchFilter ? await scopedQuery.or(searchFilter) : await scopedQuery);

      if (error && shouldRetryWithoutUrgentFields(error)) {
        const fallbackQuery = supabase
          .from("tickets")
          .select(
            "id, job_number, request_summary, request_details, status, updated_at, created_at, assigned_to, requester_name, visible_to_user_id",
          )
          .in("status", activeTicketStatuses)
          .limit(25);

        const fallbackScopedQuery = currentUserIsAdmin
          ? fallbackQuery
          : fallbackQuery.or(`user_id.eq.${currentUserId ?? ""},visible_to_user_id.eq.${currentUserId ?? ""}`);

        ({ data, error } = searchFilter ? await fallbackScopedQuery.or(searchFilter) : await fallbackScopedQuery);
      }

      if (error || !data) {
        setSearchResult(localResult);
        return;
      }

      const remoteResult = resolveQuickSearch(
        searchQuery,
        data as HomepageTicket[],
      );

      setSearchResult(remoteResult);
    } catch {
      setSearchResult(localResult);
    } finally {
      setIsSearchLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,#f8fafc_0%,#eef2f7_48%,#e2e8f0_100%)] px-6 py-8 text-slate-900 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <nav className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-[1.75rem] border border-white/70 bg-white/80 px-5 py-4 shadow-[0_18px_55px_-34px_rgba(15,23,42,0.35)] backdrop-blur">
          <RelayLogo />
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-600">
            {!isLoggedIn ? (
              <Link
                href="/login"
                className="rounded-full px-4 py-2 transition hover:bg-slate-100"
              >
                Login
              </Link>
            ) : null}
            <Link
              href="/legal"
              className="rounded-full px-4 py-2 transition hover:bg-slate-100"
            >
              Legal
            </Link>
            {isLoggedIn ? (
              <Link
                href="/settings"
                className="rounded-full px-4 py-2 transition hover:bg-slate-100"
              >
                Settings
              </Link>
            ) : null}
            {isLoggedIn ? (
              <>
                <Link
                  href="/submit"
                  className="rounded-full px-4 py-2 transition hover:bg-slate-100"
                >
                  Submit Ticket
                </Link>
                <RoleAwareRequestsLink className="rounded-full px-4 py-2 transition hover:bg-slate-100" />
                <Link
                  href="/tasks"
                  className="rounded-full px-4 py-2 transition hover:bg-slate-100"
                >
                  Tasks
                  <NotificationBadge count={taskUnreadCount} />
                </Link>
              </>
            ) : null}
            {isAdmin ? (
              <>
                <Link
                  href="/console"
                  className="rounded-full px-4 py-2 transition hover:bg-slate-100"
                >
                  Operations Console
                </Link>
                <Link
                  href="/incidents"
                  className="rounded-full px-4 py-2 transition hover:bg-slate-100"
                >
                  Workshop Control
                </Link>
                <Link
                  href="/control"
                  className="rounded-full px-4 py-2 transition hover:bg-slate-100"
                >
                  Admin Control
                </Link>
                <Link
                  href="/admin"
                  className="rounded-full px-4 py-2 transition hover:bg-slate-100"
                >
                  Parts Control
                  <NotificationBadge count={adminBadgeCount} />
                </Link>
              </>
            ) : null}
            {isLoggedIn ? <LogoutButton /> : null}
          </div>
        </nav>

        <div className="flex min-h-[calc(100vh-9rem)] items-start">
          <section className="w-full overflow-hidden rounded-[2rem] border border-white/80 bg-white/90 shadow-[0_28px_80px_-32px_rgba(15,23,42,0.35)] backdrop-blur">
            <div className="grid gap-8 px-8 py-10 sm:px-10 sm:py-12 lg:grid-cols-[1.08fr_0.92fr] lg:px-12 lg:py-14">
              <div className="flex flex-col justify-between gap-8">
                <div className="space-y-8">
                  <div className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-50 px-4 py-1.5 text-[11px] font-semibold tracking-[0.24em] text-slate-600">
                    Internal Control Point
                  </div>

                  <div className="space-y-4">
                    {isLoggedIn && displayName ? (
                      <p className="text-sm font-medium uppercase tracking-[0.18em] text-slate-500">
                        Hello, {displayName}
                      </p>
                    ) : null}
                    <h1 className="text-8xl font-semibold tracking-[-0.12em] text-slate-950 sm:text-[7rem] lg:text-[9.5rem]">
                      ASSETCARE+
                    </h1>
                    <p className="max-w-lg text-lg font-medium tracking-[-0.02em] text-slate-600">
                      Parts requests, updates, and operator activity in one view.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  {isLoggedIn ? (
                    <>
                      <Link
                        href="/submit"
                        className="inline-flex h-12 items-center justify-center rounded-xl bg-[color:var(--accent)] px-6 text-sm font-semibold text-[color:var(--accent-foreground)] transition hover:bg-[color:var(--brand-primary-strong)]"
                      >
                        Submit Ticket
                      </Link>
                      <RoleAwareRequestsLink
                        className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
                        userLabel="View My Requests"
                        adminLabel="Open Smart Search"
                      />
                      <Link
                        href="/settings"
                        className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
                      >
                        Settings
                      </Link>
                    </>
                  ) : (
                    <Link
                      href="/login"
                      className="inline-flex h-12 items-center justify-center rounded-xl bg-[color:var(--accent)] px-6 text-sm font-semibold text-[color:var(--accent-foreground)] transition hover:bg-[color:var(--brand-primary-strong)]"
                    >
                      Login
                    </Link>
                  )}
                  {isAdmin ? (
                    <>
                      <Link
                        href="/console"
                        className="inline-flex h-12 items-center justify-center rounded-xl bg-[color:var(--accent)] px-6 text-sm font-semibold text-[color:var(--accent-foreground)] transition hover:bg-[color:var(--brand-primary-strong)]"
                      >
                        Operations Console
                      </Link>
                      <Link
                        href="/incidents"
                        className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-6 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-white"
                      >
                        Workshop Control
                      </Link>
                      <Link
                        href="/control"
                        className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-6 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-white"
                      >
                        Admin Control
                      </Link>
                      <Link
                        href="/admin"
                        className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-6 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-white"
                      >
                        Parts Control
                        <NotificationBadge count={adminBadgeCount} />
                      </Link>
                    </>
                  ) : null}
                </div>

                <form
                  onSubmit={handleQuickSearch}
                  className="rounded-3xl border border-slate-200 bg-[linear-gradient(180deg,#f8fafc_0%,#f1f5f9_100%)] p-5"
                >
                  <div className="space-y-2">
                    <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                      Quick Search
                    </p>
                    <p className="text-sm leading-6 text-slate-500">
                      Ask about a job number or search request status instantly.
                    </p>
                  </div>
                  <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <input
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      placeholder="Try: Is job 1191 done?"
                      className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-400"
                    />
                    <button
                      type="submit"
                      disabled={isSearchLoading}
                      className="inline-flex h-12 items-center justify-center rounded-xl bg-[color:var(--accent)] px-5 text-sm font-semibold text-[color:var(--accent-foreground)] transition hover:bg-[color:var(--brand-primary-strong)]"
                    >
                      {isSearchLoading ? "Searching..." : "Search"}
                    </button>
                  </div>
                  {searchResult ? (
                    <div className="mt-4 rounded-2xl border border-slate-200 bg-white px-4 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {searchResult.title}
                          </p>
                          <p className="mt-2 text-sm leading-6 text-slate-600">
                            {searchResult.detail}
                          </p>
                        </div>
                        {searchResult.status ? (
                          <StatusPill status={searchResult.status} />
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </form>
              </div>

              <aside className="rounded-[1.75rem] border border-slate-200 bg-[linear-gradient(180deg,#f8fafc_0%,#f1f5f9_100%)] p-6 sm:p-7">
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                        Recent Updates
                      </p>
                      <p className="text-sm leading-6 text-slate-500">
                        {updatesMode === "live"
                          ? "Latest activity from your requests."
                          : "Recent request activity snapshot."}
                      </p>
                    </div>
                    <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                      {updatesMode}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {updates.map((update) => (
                      <RequestUpdateItem key={update.id} update={update} />
                    ))}
                  </div>
                </div>
              </aside>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

function RequestUpdateItem({ update }: { update: HomepageUpdate }) {
  const [relativeTime, setRelativeTime] = useState("recently");

  useEffect(() => {
    const refreshRelativeTime = () => {
      setRelativeTime(formatRelativeTime(update.updated_at));
    };

    const initialTimer = window.setTimeout(refreshRelativeTime, 0);
    const refreshTimer = window.setInterval(refreshRelativeTime, 60_000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(refreshTimer);
    };
  }, [update.updated_at]);

  return (
    <article
      className={`rounded-2xl border bg-white px-4 py-4 shadow-[0_18px_40px_-36px_rgba(15,23,42,0.55)] ${
        isUrgentTicket(update) ? "border-red-200 bg-red-50/70" : "border-slate-200"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Job {update.job_number || "Not set"}
          </p>
          <p className="text-sm font-semibold text-slate-900">
            {update.request_summary || update.request_details || "Request update"}
          </p>
        </div>
        <div className="space-y-2 text-right">
          <StatusPill status={update.status ?? "PENDING"} />
          {isUrgentTicket(update) ? (
            <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-red-700">
              Urgent
            </span>
          ) : null}
        </div>
      </div>
      <p className="mt-3 text-xs font-medium uppercase tracking-[0.16em] text-slate-500">
        Updated {relativeTime}
      </p>
    </article>
  );
}

function StatusPill({ status }: { status: string }) {
  const tone = getStatusTone(status);

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] ${tone}`}
    >
      <span className="h-2 w-2 rounded-full bg-current opacity-70" />
      {status}
    </span>
  );
}

function getStatusTone(status: string) {
  switch (status) {
    case "QUERY":
      return "border-orange-200 bg-orange-50 text-orange-900";
    case "ESTIMATE":
      return "border-violet-200 bg-violet-50 text-violet-900";
    case "QUOTE":
      return "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-900";
    case "IN_PROGRESS":
      return "border-blue-200 bg-blue-50 text-blue-900";
    case "ORDERED":
      return "border-sky-200 bg-sky-50 text-sky-900";
    case "READY":
      return "border-emerald-200 bg-emerald-50 text-emerald-900";
    case "COMPLETED":
      return "border-slate-200 bg-slate-100 text-slate-800";
    default:
      return "border-amber-200 bg-amber-50 text-amber-900";
  }
}

function formatRelativeTime(value: string | null) {
  if (!value) {
    return "recently";
  }

  const minutes = Math.max(
    1,
    Math.round((Date.now() - new Date(value).getTime()) / 1000 / 60),
  );

  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.round(minutes / 60);

  if (hours < 24) {
    return `${hours}h ago`;
  }

  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function resolveDisplayName(fullName?: string | null, email?: string | null) {
  if (fullName?.trim()) {
    return fullName.trim();
  }

  if (email?.includes("@")) {
    return email.split("@")[0];
  }

  return "User";
}

function resolveQuickSearch(query: string, tickets: HomepageTicket[]) {
  const normalized = query.trim().toLowerCase();

  if (!normalized) {
    return {
      title: "Quick Search",
      detail: "Enter a job number or ask about the status of a request.",
      status: null,
    };
  }

  const jobNumberMatch = query.match(/[A-Za-z0-9-]{3,}/);
  const matchedTicket = tickets.find((ticket) => {
    const jobNumber = ticket.job_number?.toLowerCase();
    const summary = (ticket.request_summary || ticket.request_details || "").toLowerCase();

    if (jobNumberMatch && jobNumber === jobNumberMatch[0].toLowerCase()) {
      return true;
    }

    return summary.includes(normalized);
  });

  if (!matchedTicket) {
    return {
      title: "No matching request found",
      detail: "Try a job number or a clearer request phrase.",
      status: null,
    };
  }

  const summary =
    matchedTicket.request_summary || matchedTicket.request_details || "No request summary recorded.";
  const status = matchedTicket.status ?? "PENDING";
  const updated = formatRelativeTime(matchedTicket.updated_at);

  if (normalized.includes("done") || normalized.includes("complete")) {
    return {
      title: `Job ${matchedTicket.job_number || matchedTicket.id}`,
      detail:
        status === "COMPLETED"
          ? `${summary} is completed. Last updated ${updated}.`
          : `${summary} is not completed. Current status is ${status}. Last updated ${updated}.`,
      status,
    };
  }

  if (
    normalized.includes("status") ||
    normalized.includes("ready") ||
    normalized.includes("ordered") ||
    normalized.includes("query")
  ) {
    return {
      title: `Job ${matchedTicket.job_number || matchedTicket.id}`,
      detail: `${summary}. Current status is ${status}. Last updated ${updated}.`,
      status,
    };
  }

  return {
    title: `Job ${matchedTicket.job_number || matchedTicket.id}`,
    detail: `${summary}. Handled by ${matchedTicket.assigned_to || "Stores queue"}. Current status is ${status}.`,
    status,
  };
}
