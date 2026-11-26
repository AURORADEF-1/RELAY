"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AuthGuard } from "@/components/auth-guard";
import { ConsoleIcon } from "@/components/console/console-icon";
import { ConsoleShell } from "@/components/console/console-shell";
import { NotificationBadge } from "@/components/notification-badge";
import { MachineReferenceIndicator } from "@/components/machine-reference-indicator";
import { useNotifications } from "@/components/notification-provider";
import { StatusBadge } from "@/components/status-badge";
import {
  notifyAdminsOfPartCollected,
  notifyAdminsOfPartReturned,
} from "@/lib/notifications";
import { getCurrentUserWithRole } from "@/lib/profile-access";
import {
  buildRequesterReturnComment,
  isRequesterCollectedComment,
  isRequesterReturnComment,
} from "@/lib/requester-ticket-actions";
import { confirmOwnTicketCollectionManually } from "@/lib/ticket-collection";
import { formatOperationalDate } from "@/lib/ticket-operational";
import { sanitizeUserFacingError } from "@/lib/security";
import { activeTicketStatuses } from "@/lib/statuses";
import {
  compareTicketsByPriority,
  isUrgentTicket,
  shouldRetryWithoutUrgentFields,
} from "@/lib/ticket-urgency";
import { getSupabaseClient } from "@/lib/supabase";
import { canViewAllRequests } from "@/lib/access-groups";

type Ticket = {
  id: string;
  user_id?: string | null;
  visible_to_user_id?: string | null;
  requester_name?: string | null;
  machine_reference: string | null;
  machine_number?: string | null;
  machine_make?: string | null;
  machine_model?: string | null;
  machine_serial_number?: string | null;
  machine_verified?: boolean | null;
  job_number: string | null;
  request_summary: string | null;
  request_details: string | null;
  status: string | null;
  updated_at: string | null;
  assigned_to?: string | null;
  expected_delivery_date?: string | null;
  bin_location?: string | null;
  is_urgent?: boolean | null;
  urgent_flagged_at?: string | null;
  urgent_reminder_dismissed_at?: string | null;
};

const REQUESTS_VIEW_STORAGE_KEY = "relay-requester-requests-view-mode";

export default function RequestsPage() {
  const { requesterUnreadCount, adminBadgeCount } = useNotifications();
  const [hasSharedRequestView, setHasSharedRequestView] = useState(false);
  const [viewMode, setViewMode] = useState<"standard" | "dynamic">(() => {
    if (typeof window === "undefined") {
      return "standard";
    }

    return window.localStorage.getItem(REQUESTS_VIEW_STORAGE_KEY) === "dynamic"
      ? "dynamic"
      : "standard";
  });
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [collectedTicketIds, setCollectedTicketIds] = useState<Set<string>>(new Set());
  const [returnedTicketIds, setReturnedTicketIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [workingActionTicketId, setWorkingActionTicketId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [returnDialogTicketId, setReturnDialogTicketId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState("");

  const loadTickets = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");

    const supabase = getSupabaseClient();

    if (!supabase) {
      setTickets([]);
      setErrorMessage("Supabase environment variables are not configured.");
      setIsLoading(false);
      return;
    }

    const { user, isAdmin, accessGroup } = await getCurrentUserWithRole(supabase);

    if (!user) {
      setTickets([]);
      setErrorMessage("Sign in to view your requests.");
      setIsLoading(false);
      return;
    }

    const canSearchAll = canViewAllRequests(isAdmin, accessGroup);
    setHasSharedRequestView(canSearchAll);

    let query = supabase
      .from("tickets")
      .select("*")
      .in("status", activeTicketStatuses);

    if (!canSearchAll) {
      query = query.or(`user_id.eq.${user.id},visible_to_user_id.eq.${user.id}`);
    }

    let { data, error } = await query;

    if (error && shouldRetryWithoutUrgentFields(error)) {
      let fallbackQuery = supabase
        .from("tickets")
        .select("*")
        .in("status", activeTicketStatuses);

      if (!canSearchAll) {
        fallbackQuery = fallbackQuery.or(`user_id.eq.${user.id},visible_to_user_id.eq.${user.id}`);
      }

      ({ data, error } = await fallbackQuery);
    }

    if (error) {
      setTickets([]);
      setErrorMessage(
        sanitizeUserFacingError(error, "Unable to load your requests right now."),
      );
      setIsLoading(false);
      return;
    }

    const nextTickets = [...((data ?? []) as Ticket[])].sort(compareTicketsByPriority);
    setTickets(nextTickets);

    if (nextTickets.length > 0) {
      const { data: updates } = await supabase
        .from("ticket_updates")
        .select("ticket_id, comment")
        .in(
          "ticket_id",
          nextTickets.map((ticket) => ticket.id),
        );

      setCollectedTicketIds(
        new Set(
          (updates ?? [])
            .filter((update) => isRequesterCollectedComment(update.comment))
            .map((update) => update.ticket_id)
            .filter((ticketId): ticketId is string => typeof ticketId === "string"),
        ),
      );
      setReturnedTicketIds(
        new Set(
          (updates ?? [])
            .filter((update) => isRequesterReturnComment(update.comment))
            .map((update) => update.ticket_id)
            .filter((ticketId): ticketId is string => typeof ticketId === "string"),
        ),
      );
    } else {
      setCollectedTicketIds(new Set());
      setReturnedTicketIds(new Set());
    }

    setIsLoading(false);
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadTickets();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadTickets]);

  const filteredTickets = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    if (!normalizedQuery) {
      return tickets;
    }

    return tickets.filter((ticket) =>
      [
        ticket.job_number,
        ticket.machine_reference,
        ticket.request_summary,
        ticket.request_details,
        ticket.assigned_to,
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(normalizedQuery)),
    ).sort(compareTicketsByPriority);
  }, [searchQuery, tickets]);

  async function handleMarkCollected(ticket: Ticket) {
    const supabase = getSupabaseClient();

    if (!supabase) {
      setErrorMessage("Supabase environment variables are not configured.");
      return;
    }

    setWorkingActionTicketId(ticket.id);
    setErrorMessage("");

    try {
      await confirmOwnTicketCollectionManually(supabase, ticket.id);

      setCollectedTicketIds((current) => new Set(current).add(ticket.id));

      try {
        await notifyAdminsOfPartCollected(supabase, {
          ticketId: ticket.id,
          requesterName: ticket.requester_name ?? null,
          jobNumber: ticket.job_number ?? null,
          requestSummary: ticket.request_summary ?? ticket.request_details,
        });
      } catch (notificationError) {
        console.error("Failed to notify admins that a part was collected", notificationError);
      }
    } catch (error) {
      setErrorMessage(
        sanitizeUserFacingError(
          error,
          "Unable to mark the request as collected.",
        ),
      );
    } finally {
      setWorkingActionTicketId(null);
    }
  }

  async function handleRequestReturn(ticket: Ticket) {
    const trimmedReason = returnReason.trim();

    if (!trimmedReason) {
      setErrorMessage("Please give a reason for the return request.");
      return;
    }

    const supabase = getSupabaseClient();

    if (!supabase) {
      setErrorMessage("Supabase environment variables are not configured.");
      return;
    }

    setWorkingActionTicketId(ticket.id);
    setErrorMessage("");

    try {
      const returnComment = buildRequesterReturnComment(trimmedReason);
      const nextUpdatedAt = new Date().toISOString();

      const { error: updateError } = await supabase
        .from("tickets")
        .update({
          status: "QUERY",
          updated_at: nextUpdatedAt,
        })
        .eq("id", ticket.id);

      if (updateError) {
        throw new Error(updateError.message);
      }

      const { error: updateInsertError } = await supabase.from("ticket_updates").insert([
        {
          ticket_id: ticket.id,
          status: "QUERY",
        },
        {
          ticket_id: ticket.id,
          comment: returnComment,
        },
      ]);

      if (updateInsertError) {
        throw new Error(updateInsertError.message);
      }

      setTickets((current) =>
        current.map((currentTicket) =>
          currentTicket.id === ticket.id
            ? {
                ...currentTicket,
                status: "QUERY",
                updated_at: nextUpdatedAt,
              }
            : currentTicket,
        ),
      );
      setReturnedTicketIds((current) => new Set(current).add(ticket.id));
      setReturnDialogTicketId(null);
      setReturnReason("");

      try {
        await notifyAdminsOfPartReturned(supabase, {
          ticketId: ticket.id,
          requesterName: ticket.requester_name ?? null,
          jobNumber: ticket.job_number ?? null,
          requestSummary: ticket.request_summary ?? ticket.request_details,
          reason: trimmedReason,
        });
      } catch (notificationError) {
        console.error("Failed to notify admins that a part was returned", notificationError);
      }
    } catch (error) {
      setErrorMessage(
        sanitizeUserFacingError(error, "Unable to request a part return."),
      );
    } finally {
      setWorkingActionTicketId(null);
    }
  }

  return (
    <AuthGuard>
      <ConsoleShell
        shellClassName="console-shell-requester"
        contentClassName="requester-requests-content"
        eyebrow={hasSharedRequestView ? "AssetCare+ operations" : "AssetCare+ requester"}
        title={hasSharedRequestView ? "Request search" : "My requests"}
        searchValue={searchQuery}
        searchPlaceholder="Search jobs, machines or parts"
        onSearchChange={setSearchQuery}
        actions={
          <>
            <select
              value={viewMode}
              onChange={(event) => {
                const nextMode = event.target.value as "standard" | "dynamic";
                setViewMode(nextMode);
                window.localStorage.setItem(REQUESTS_VIEW_STORAGE_KEY, nextMode);
              }}
              className="console-command-select"
              aria-label="Request view"
            >
              <option value="standard">Table view</option>
              <option value="dynamic">Card view</option>
            </select>
            <button
              type="button"
              onClick={() => void loadTickets()}
              disabled={isLoading}
              className="console-command-action"
            >
              <ConsoleIcon name="refresh" className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              <span>{isLoading ? "Syncing" : "Refresh"}</span>
            </button>
          </>
        }
      >
        <section className="console-queue-panel requester-requests-panel !mt-0 min-w-0 max-w-full p-3 sm:p-6">
          <div className="requester-dashboard-header flex min-w-0 flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
            <div className="min-w-0 max-w-3xl space-y-4 sm:space-y-5">
              <div className="requester-dashboard-kicker inline-flex rounded-full px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.24em]">
                Requester Dashboard
              </div>
              <h1 className="requester-dashboard-title break-words text-3xl font-semibold tracking-[-0.04em] sm:text-5xl">
                {hasSharedRequestView ? "Smart Search" : "My Requests"}
                <NotificationBadge count={hasSharedRequestView ? adminBadgeCount : requesterUnreadCount} />
              </h1>
              <p className="requester-dashboard-copy text-base leading-8">
                Track every active parts request, see collection locations and open a
                ticket for its latest update.
              </p>
              {!hasSharedRequestView ? (
                <div className="requester-primary-actions">
                  <Link href="/submit" className="requester-new-request-button">
                    <ConsoleIcon name="ticket" className="h-4 w-4" />
                    New parts request
                  </Link>
                  <span>Updates appear here automatically.</span>
                </div>
              ) : null}
            </div>

            <div className="request-status-grid grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-7" aria-label="Request status summary">
              {activeTicketStatuses.map((status) => (
                <div
                  key={status}
                  className="request-status-summary"
                  data-status={status}
                >
                  <p className="request-status-summary-label text-[11px] font-semibold tracking-[0.1em] text-slate-500 sm:tracking-[0.14em]">
                    {status.replaceAll("_", " ")}
                  </p>
                  <p className="mt-1 text-xl font-semibold text-slate-900">
                    {tickets.filter((ticket) => ticket.status === status).length}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {errorMessage ? (
            <div className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {errorMessage}
            </div>
          ) : null}

          {viewMode === "dynamic" ? (
            <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {isLoading ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
                  Loading requests...
                </div>
              ) : filteredTickets.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
                  No requests match the current search.
                </div>
              ) : (
                filteredTickets.map((ticket) => (
                  <article
                    key={ticket.id}
                    data-status={ticket.status ?? "PENDING"}
                    className={`request-ticket-card min-w-0 max-w-full overflow-hidden rounded-2xl border bg-[linear-gradient(180deg,#ffffff_0%,#f8fafc_100%)] p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-[0_18px_45px_-32px_rgba(15,23,42,0.28)] sm:rounded-3xl sm:p-5 ${getDynamicRequestCardTone(
                      ticket.status,
                    )} ${isUrgentTicket(ticket) ? "ring-2 ring-red-300" : ""}`}
                  >
                    <div className="request-card-header flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                          Job
                        </p>
                        <p className="mt-2 min-w-0 break-words text-xl font-semibold text-slate-900 sm:truncate">
                          <Link
                            href={`/tickets/${ticket.id}`}
                            className="transition hover:text-slate-600"
                          >
                            {ticket.job_number ?? "No job number"}
                          </Link>
                        </p>
                        <p className="mt-1 min-w-0 overflow-hidden text-sm text-slate-500">
                          <MachineReferenceIndicator machine={ticket} prefix="Machine " />
                        </p>
                      </div>
                      <div className="request-card-status min-w-0">
                        <p className="console-section-label">Current status</p>
                        <StatusBadge status={ticket.status ?? "PENDING"} />
                        {isUrgentTicket(ticket) ? (
                          <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-red-700">
                            Urgent
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <p className="request-card-description mt-5 line-clamp-4 min-w-0 text-sm leading-7 text-slate-700">
                      {ticket.request_summary ?? ticket.request_details ?? "-"}
                    </p>

                    <div className="request-card-metadata mt-5">
                      <span className="request-card-meta-pill uppercase tracking-[0.1em]">
                        Updated {formatDate(ticket.updated_at)}
                      </span>
                      <span className="request-card-meta-pill">
                        {ticket.assigned_to ?? "Stores queue"}
                      </span>
                      {ticket.expected_delivery_date ? (
                        <span className="request-card-meta-pill">
                          Expected {formatOperationalDate(ticket.expected_delivery_date)}
                        </span>
                      ) : null}
                      {ticket.bin_location ? (
                        <span className="request-card-meta-pill border-emerald-200 bg-emerald-50 text-emerald-700">
                          Bin {ticket.bin_location}
                        </span>
                      ) : null}
                    </div>

                    <div className="request-card-footer mt-5 flex min-w-0 flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <Link
                        href={`/tickets/${ticket.id}`}
                        className="inline-flex min-h-11 items-center text-sm font-semibold text-slate-700 transition hover:text-slate-950 focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                      >
                        Open request
                      </Link>
                      {ticket.status === "READY" && !collectedTicketIds.has(ticket.id) && !returnedTicketIds.has(ticket.id) ? (
                        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
                          <button
                            type="button"
                            onClick={() => void handleMarkCollected(ticket)}
                            disabled={workingActionTicketId === ticket.id}
                            className="inline-flex h-10 items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {workingActionTicketId === ticket.id ? "Saving..." : "Confirm Collection"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReturnDialogTicketId(ticket.id);
                              setReturnReason("");
                              setErrorMessage("");
                            }}
                            disabled={workingActionTicketId === ticket.id}
                            className="inline-flex h-10 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-700 transition hover:border-amber-400 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            Return Part
                          </button>
                        </div>
                      ) : collectedTicketIds.has(ticket.id) ? (
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
                          Collection confirmed
                        </p>
                      ) : returnedTicketIds.has(ticket.id) ? (
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
                          Return requested
                        </p>
                      ) : null}
                    </div>
                    {returnDialogTicketId === ticket.id ? (
                      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
                        <label className="block text-xs font-semibold uppercase tracking-[0.16em] text-amber-800">
                          Reason for return
                        </label>
                        <textarea
                          value={returnReason}
                          onChange={(event) => setReturnReason(event.target.value)}
                          rows={3}
                          placeholder="Tell Stores why this part needs to be returned."
                          className="mt-2 w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-amber-300"
                        />
                        <div className="mt-3 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setReturnDialogTicketId(null);
                              setReturnReason("");
                            }}
                            className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRequestReturn(ticket)}
                            disabled={workingActionTicketId === ticket.id}
                            className="inline-flex h-10 items-center justify-center rounded-xl border border-amber-300 bg-amber-100 px-4 text-sm font-semibold text-amber-800 transition hover:border-amber-400 hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {workingActionTicketId === ticket.id ? "Saving..." : "Submit Return Request"}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                ))
              )}
            </div>
          ) : (
            <div className="mt-8 overflow-hidden rounded-3xl border border-slate-200 shadow-[0_18px_50px_-40px_rgba(15,23,42,0.4)]">
              <div className="hidden overflow-x-auto lg:block">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                      <th className="px-6 py-4">Job Number</th>
                      <th className="px-6 py-4">Parts Requested</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4">Updated</th>
                      <th className="px-6 py-4">Handled By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {isLoading ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-6 py-10 text-center text-sm text-slate-500"
                        >
                          Loading requests...
                        </td>
                      </tr>
                    ) : filteredTickets.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-6 py-10 text-center text-sm text-slate-500"
                        >
                          No requests match the current search.
                        </td>
                      </tr>
                    ) : (
                      filteredTickets.map((ticket) => (
                        <tr key={ticket.id} className="request-ticket-row align-top" data-status={ticket.status ?? "PENDING"}>
                          <td className="px-6 py-5 text-sm text-slate-600">
                            <div className="space-y-1">
                              <Link
                                href={`/tickets/${ticket.id}`}
                                className="text-base font-semibold text-slate-900 transition hover:text-slate-600"
                              >
                                {ticket.job_number ?? "No job number"}
                              </Link>
                              <p className="text-xs text-slate-500">
                                <MachineReferenceIndicator machine={ticket} prefix="Machine " />
                              </p>
                            </div>
                          </td>
                          <td className="px-6 py-5 text-sm text-slate-600">
                            <div className="space-y-2">
                            <Link
                              href={`/tickets/${ticket.id}`}
                              className="font-semibold text-slate-900 transition hover:text-slate-600"
                            >
                              {ticket.request_summary ?? ticket.request_details ?? "-"}
                            </Link>
                              <p className="text-xs uppercase tracking-wide text-slate-500">
                                Request record only
                              </p>
                            </div>
                          </td>
                          <td className="px-6 py-5">
                      <div className="space-y-2 text-right">
                        <StatusBadge status={ticket.status ?? "PENDING"} />
                        {isUrgentTicket(ticket) ? (
                          <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-red-700">
                            Urgent
                          </span>
                        ) : null}
                      </div>
                          </td>
                          <td className="px-6 py-5 text-sm text-slate-500">
                            {formatDate(ticket.updated_at)}
                          </td>
                          <td className="px-6 py-5 text-sm text-slate-500">
                            <div className="space-y-2">
                              <p>{ticket.assigned_to ?? "Stores queue"}</p>
                              {ticket.expected_delivery_date ? (
                                <p className="text-xs text-slate-500">
                                  Expected {formatOperationalDate(ticket.expected_delivery_date)}
                                </p>
                              ) : null}
                              {ticket.bin_location ? (
                                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
                                  Bin {ticket.bin_location}
                                </p>
                              ) : null}
                              {ticket.status === "READY" && !collectedTicketIds.has(ticket.id) && !returnedTicketIds.has(ticket.id) ? (
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void handleMarkCollected(ticket)}
                                    disabled={workingActionTicketId === ticket.id}
                                    className="inline-flex h-9 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    {workingActionTicketId === ticket.id ? "Saving..." : "Confirm Collection"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReturnDialogTicketId(ticket.id);
                                      setReturnReason("");
                                      setErrorMessage("");
                                    }}
                                    disabled={workingActionTicketId === ticket.id}
                                    className="inline-flex h-9 items-center justify-center rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-amber-700 transition hover:border-amber-400 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    Return Part
                                  </button>
                                </div>
                              ) : collectedTicketIds.has(ticket.id) ? (
                                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
                                  Collection confirmed
                                </p>
                              ) : returnedTicketIds.has(ticket.id) ? (
                                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
                                  Return requested
                                </p>
                              ) : null}
                              {returnDialogTicketId === ticket.id ? (
                                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                                  <textarea
                                    value={returnReason}
                                    onChange={(event) => setReturnReason(event.target.value)}
                                    rows={3}
                                    placeholder="Tell Stores why this part needs to be returned."
                                    className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-amber-300"
                                  />
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReturnDialogTicketId(null);
                                        setReturnReason("");
                                      }}
                                      className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold uppercase tracking-[0.16em] text-slate-700 transition hover:bg-slate-50"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleRequestReturn(ticket)}
                                      disabled={workingActionTicketId === ticket.id}
                                      className="inline-flex h-9 items-center justify-center rounded-lg border border-amber-300 bg-amber-100 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-amber-800 transition hover:border-amber-400 hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                      {workingActionTicketId === ticket.id ? "Saving..." : "Submit Return Request"}
                                    </button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="grid min-w-0 gap-3 bg-slate-50 p-3 sm:gap-4 sm:p-4 lg:hidden">
                {isLoading ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
                    Loading requests...
                  </div>
                ) : filteredTickets.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
                    No requests match the current search.
                  </div>
                ) : (
                  filteredTickets.map((ticket) => (
                    <article
                      key={ticket.id}
                      data-status={ticket.status ?? "PENDING"}
                      className={`request-ticket-card min-w-0 max-w-full overflow-hidden rounded-2xl border bg-white p-4 shadow-sm sm:rounded-3xl sm:p-5 ${
                        isUrgentTicket(ticket) ? "border-red-200 ring-2 ring-red-200" : "border-slate-200"
                      }`}
                    >
                      <div className="request-card-header flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-slate-500">
                            Job Number
                          </p>
                          <p className="mt-2 min-w-0 break-words text-lg font-semibold text-slate-900">
                            <Link
                              href={`/tickets/${ticket.id}`}
                              className="transition hover:text-slate-600"
                            >
                              {ticket.job_number ?? "No job number"}
                            </Link>
                          </p>
                          <p className="mt-1 min-w-0 overflow-hidden text-sm text-slate-500">
                            <MachineReferenceIndicator machine={ticket} prefix="Machine " />
                          </p>
                        </div>
                        <div className="request-card-status min-w-0">
                          <p className="console-section-label">Current status</p>
                          <StatusBadge status={ticket.status ?? "PENDING"} />
                        </div>
                      </div>
                      <p className="request-card-description mt-4 min-w-0 text-sm leading-7 text-slate-600">
                        {ticket.request_summary ?? ticket.request_details ?? "-"}
                      </p>
                      <div className="request-card-metadata mt-4">
                        <span className="request-card-meta-pill uppercase tracking-[0.1em]">Updated {formatDate(ticket.updated_at)}</span>
                        <span className="request-card-meta-pill">Handled by {ticket.assigned_to ?? "Stores queue"}</span>
                        {ticket.expected_delivery_date ? (
                          <span className="request-card-meta-pill">Expected {formatOperationalDate(ticket.expected_delivery_date)}</span>
                        ) : null}
                        {ticket.bin_location ? (
                          <span className="request-card-meta-pill border-emerald-200 bg-emerald-50 text-emerald-700">Bin {ticket.bin_location}</span>
                        ) : null}
                      </div>
                      <div className="request-card-footer mt-4">
                        <Link
                          href={`/tickets/${ticket.id}`}
                          className="inline-flex min-h-11 items-center text-sm font-semibold text-slate-700 transition hover:text-slate-950 focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        >
                          Open request
                        </Link>
                      </div>
                      {ticket.status === "READY" && !collectedTicketIds.has(ticket.id) && !returnedTicketIds.has(ticket.id) ? (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleMarkCollected(ticket)}
                            disabled={workingActionTicketId === ticket.id}
                            className="inline-flex h-10 items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {workingActionTicketId === ticket.id ? "Saving..." : "Confirm Collection"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReturnDialogTicketId(ticket.id);
                              setReturnReason("");
                              setErrorMessage("");
                            }}
                            disabled={workingActionTicketId === ticket.id}
                            className="inline-flex h-10 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-700 transition hover:border-amber-400 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            Return Part
                          </button>
                        </div>
                      ) : collectedTicketIds.has(ticket.id) ? (
                        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
                          Collection confirmed
                        </p>
                      ) : returnedTicketIds.has(ticket.id) ? (
                        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
                          Return requested
                        </p>
                      ) : null}
                      {returnDialogTicketId === ticket.id ? (
                        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                          <label className="block text-xs font-semibold uppercase tracking-[0.16em] text-amber-800">
                            Reason for return
                          </label>
                          <textarea
                            value={returnReason}
                            onChange={(event) => setReturnReason(event.target.value)}
                            rows={3}
                            placeholder="Tell Stores why this part needs to be returned."
                            className="mt-2 w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-amber-300"
                          />
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setReturnDialogTicketId(null);
                                setReturnReason("");
                              }}
                              className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRequestReturn(ticket)}
                              disabled={workingActionTicketId === ticket.id}
                              className="inline-flex h-10 items-center justify-center rounded-xl border border-amber-300 bg-amber-100 px-4 text-sm font-semibold text-amber-800 transition hover:border-amber-400 hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {workingActionTicketId === ticket.id ? "Saving..." : "Submit Return Request"}
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </article>
                  ))
                )}
              </div>
            </div>
          )}
          </section>
      </ConsoleShell>
    </AuthGuard>
  );
}

function formatDate(value: string | null) {
  if (!value) {
    return "-";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function getDynamicRequestCardTone(status: string | null) {
  switch (status) {
    case "PENDING":
      return "border-slate-200";
    case "QUERY":
      return "border-amber-200 bg-amber-50/40";
    case "IN_PROGRESS":
      return "border-sky-200 bg-sky-50/40";
    case "ORDERED":
      return "border-violet-200 bg-violet-50/40";
    case "READY":
      return "border-emerald-200 bg-emerald-50/50";
    default:
      return "border-slate-200";
  }
}
