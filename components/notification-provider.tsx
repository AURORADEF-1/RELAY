"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import type {
  AuthChangeEvent,
  Session,
  RealtimeChannel,
} from "@supabase/supabase-js";
import {
  fetchUnreadNotifications,
  markNotificationsRead,
} from "@/lib/notifications";
import {
  clearCurrentUserWithRoleCache,
  getCurrentUserWithRole,
} from "@/lib/profile-access";
import { getSupabaseClient } from "@/lib/supabase";
import {
  fetchUnreadTaskCount,
  getPresenceHeartbeatMs,
  upsertUserPresence,
} from "@/lib/user-tasks";
import { activeTicketStatuses } from "@/lib/statuses";
import {
  fetchSessionControlState,
  shouldForceLogoutUser,
} from "@/lib/session-controls";
import { getAdaptivePollDelay, usePageActivity } from "@/lib/page-activity";
import { recordAdminHealthEvent } from "@/lib/admin-health";
import { isLikelySameOperatorName } from "@/lib/ticket-urgency";

type NotificationContextValue = {
  requesterUnreadCount: number;
  adminBadgeCount: number;
  taskUnreadCount: number;
  isAdmin: boolean;
  isAuthenticated: boolean;
  desktopNotificationPermission: NotificationPermission | "unsupported";
  toasts: NotificationToast[];
  dismissToast: (id: string) => Promise<void>;
  requestDesktopNotifications: () => Promise<NotificationPermission | "unsupported">;
};

type NotificationToast = {
  id: string;
  title: string;
  description: string;
  href?: string;
  tone?: "default" | "success";
  variant?: "default" | "panel";
  eyebrow?: string;
  notificationId?: string;
  persistent?: boolean;
};

type PendingTicketSummary = {
  id: string;
  job_number: string | null;
  request_summary: string | null;
  requester_name: string | null;
  created_at: string | null;
};

type UrgentTicketSummary = PendingTicketSummary & {
  assigned_to: string | null;
  urgent_flagged_at: string | null;
  updated_at: string | null;
};

const NotificationContext = createContext<NotificationContextValue>({
  requesterUnreadCount: 0,
  adminBadgeCount: 0,
  taskUnreadCount: 0,
  isAdmin: false,
  isAuthenticated: false,
  desktopNotificationPermission: "unsupported",
  toasts: [],
  dismissToast: async () => {},
  requestDesktopNotifications: async () => "unsupported",
});

const SOUND_COOLDOWN_MS = 1800;
const TOAST_DURATION_MS = 10000;
const NOTIFICATION_POLL_INTERVAL_MS = 30000;
const SESSION_CONTROL_POLL_INTERVAL_MS = 45000;
const TOASTED_NOTIFICATION_IDS_STORAGE_PREFIX = "relay-toasted-notification-ids";
const MAX_STORED_TOASTED_NOTIFICATION_IDS = 120;
const JOB_ASSIGNMENT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ADMIN_EXTENSION_NOTIFICATION_MESSAGE = "RELAY_ADMIN_NOTIFICATION";
const SYSTEM_BROADCAST_TYPE = "system_broadcast";
const SUPPORT_TICKET_NOTIFICATION_TYPE = "support_ticket";
const RELAY_NOTIFICATION_WORKER_PATH = "/relay-notifications-sw.js";
const REQUEST_NOTIFICATION_TYPES = new Set([
  "status_update",
  "operator_message",
  "ready_reminder",
  "ready_for_collection",
]);

export function canReceivePendingJobAlerts(
  adminUser: boolean,
  accessGroup: string | null | undefined,
) {
  return adminUser || accessGroup === "parts";
}

function emitAdminExtensionNotification(notification: {
  id: string;
  type: string;
  title: string;
  body: string | null;
  ticket_id: string | null;
}) {
  window.postMessage({
    source: "relay-app",
    type: ADMIN_EXTENSION_NOTIFICATION_MESSAGE,
    payload: {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      body: notification.body ?? "New AssetCare+ admin activity.",
      href: notification.ticket_id
        ? `/tickets/${notification.ticket_id}`
        : notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE
          ? "/tickets"
        : notification.type === "sign_watch" ? "/fleet/sign-watch" : (notification.type === "jcb_health" || notification.type === "trackunit_health")
          ? (notification.type === "trackunit_health" ? "/reports?tab=fleet&provider=trackunit" : "/reports?tab=fleet")
          : notification.type === "task_assigned"
          ? "/tasks"
          : "/console",
    },
  }, window.location.origin);
}

async function showRelaySystemNotification(notification: {
  title: string;
  body: string;
  href?: string;
  tag: string;
}) {
  if ("serviceWorker" in navigator) {
    await navigator.serviceWorker.register(
      RELAY_NOTIFICATION_WORKER_PATH,
      { scope: "/" },
    );
    const readyRegistration = await navigator.serviceWorker.ready;
    await readyRegistration.showNotification(notification.title, {
      body: notification.body,
      tag: notification.tag,
      data: { href: notification.href ?? "/requests" },
    });
    return;
  }

  const browserNotification = new Notification(notification.title, {
    body: notification.body,
    tag: notification.tag,
  });

  browserNotification.onclick = () => {
    window.focus();

    if (notification.href) {
      window.location.href = notification.href;
    }

    browserNotification.close();
  };
}

async function clearArchivedTicketNotifications(
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
  userId: string,
  notifications: Array<{ id: string; ticket_id: string | null }>,
) {
  const ticketIds = Array.from(
    new Set(
      notifications
        .map((notification) => notification.ticket_id)
        .filter((ticketId): ticketId is string => Boolean(ticketId)),
    ),
  );

  if (ticketIds.length === 0) {
    return new Set<string>();
  }

  const { data, error } = await supabase
    .from("tickets")
    .select("id")
    .eq("user_id", userId)
    .in("status", activeTicketStatuses)
    .in("id", ticketIds);

  if (error) {
    throw new Error(error.message);
  }

  const activeTicketIds = new Set(
    (data ?? [])
      .map((ticket) => ticket.id)
      .filter((id): id is string => typeof id === "string"),
  );

  if (activeTicketIds.size === 0) {
    if (ticketIds.length === 0) {
      return new Set<string>();
    }

    const archivedNotificationIds = notifications
      .filter((notification) => notification.ticket_id)
      .map((notification) => notification.id);

    if (archivedNotificationIds.length === 0) {
      return new Set<string>();
    }

    await markNotificationsRead(supabase, archivedNotificationIds);
    return new Set(archivedNotificationIds);
  }

  if (activeTicketIds.size === ticketIds.length) {
    return new Set<string>();
  }

  const completedNotificationIds = notifications
    .filter((notification) => notification.ticket_id && !activeTicketIds.has(notification.ticket_id))
    .map((notification) => notification.id);

  if (completedNotificationIds.length === 0) {
    return new Set<string>();
  }

  await markNotificationsRead(supabase, completedNotificationIds);
  return new Set(completedNotificationIds);
}

function shouldTrackUserPresence(pathname: string) {
  return !(
    pathname === "/login" ||
    pathname === "/legal" ||
    pathname === "/wallboard" ||
    pathname === "/plant-wallboard" ||
    pathname.startsWith("/oversight")
  );
}

function getToastedNotificationStorageKey(userId: string) {
  return `${TOASTED_NOTIFICATION_IDS_STORAGE_PREFIX}-${userId}`;
}

function readToastedNotificationIds(userId: string) {
  if (typeof window === "undefined") {
    return new Set<string>();
  }

  const rawValue = window.sessionStorage.getItem(getToastedNotificationStorageKey(userId));

  if (!rawValue) {
    return new Set<string>();
  }

  try {
    const parsed = JSON.parse(rawValue) as unknown;

    if (!Array.isArray(parsed)) {
      return new Set<string>();
    }

    return new Set(parsed.filter((id): id is string => typeof id === "string"));
  } catch {
    window.sessionStorage.removeItem(getToastedNotificationStorageKey(userId));
    return new Set<string>();
  }
}

function rememberToastedNotificationIds(userId: string, notificationIds: string[]) {
  if (typeof window === "undefined" || notificationIds.length === 0) {
    return;
  }

  const nextIds = [
    ...notificationIds,
    ...Array.from(readToastedNotificationIds(userId)),
  ].slice(0, MAX_STORED_TOASTED_NOTIFICATION_IDS);

  window.sessionStorage.setItem(
    getToastedNotificationStorageKey(userId),
    JSON.stringify(Array.from(new Set(nextIds))),
  );
}

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { isVisible, isIdle, isInteractive } = usePageActivity();
  const pathnameRef = useRef(pathname);
  const isVisibleRef = useRef(isVisible);
  const isIdleRef = useRef(isIdle);
  const isInteractiveRef = useRef(isInteractive);
  const currentUserIdRef = useRef<string | null>(null);
  const currentIsAdminRef = useRef(false);
  const lastSoundAtRef = useRef(0);
  const knownUnreadIdsRef = useRef<Set<string>>(new Set());
  const unreadNotificationsInitializedRef = useRef(false);
  const unreadSyncInFlightRef = useRef<Promise<void> | null>(null);
  const pendingCountInFlightRef = useRef<Promise<void> | null>(null);
  const latestPendingTicketIdRef = useRef<string | null>(null);
  const alertedPendingTicketIdsRef = useRef<Set<string>>(new Set());
  const pendingTicketsInitializedRef = useRef(false);
  const latestUrgentTicketSignatureRef = useRef("");
  const urgentRemindersInitializedRef = useRef(false);
  const pathReadInFlightRef = useRef<Promise<void> | null>(null);
  const notificationPollFailureCountRef = useRef(0);
  const presenceFailureCountRef = useRef(0);
  const sessionControlFailureCountRef = useRef(0);
  const isAuthenticatedRef = useRef(false);
  const notificationLifecycleVersionRef = useRef(0);
  const notificationSetupInFlightRef = useRef<Promise<void> | null>(null);
  const currentUserDisplayNameRef = useRef<string | null>(null);
  const [requesterUnreadCount, setRequesterUnreadCount] = useState(0);
  const [adminUnreadCount, setAdminUnreadCount] = useState(0);
  const [pendingTicketCount, setPendingTicketCount] = useState(0);
  const [taskUnreadCount, setTaskUnreadCount] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [desktopNotificationPermission, setDesktopNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  const [toasts, setToasts] = useState<NotificationToast[]>([]);

  const requestDesktopNotifications = useCallback(async () => {
    if (typeof Notification === "undefined") {
      setDesktopNotificationPermission("unsupported");
      return "unsupported" as const;
    }

    const permission = await Notification.requestPermission();
    setDesktopNotificationPermission(permission);

    if (permission === "granted") {
      await showRelaySystemNotification({
        title: "AssetCare+ browser alerts enabled",
        body: "Important AssetCare+ updates will now appear while AssetCare+ is open, even when its tab is in the background.",
        tag: "relay-desktop-alerts-enabled",
        href: "/requests",
      });
    }

    return permission;
  }, []);

  useEffect(() => {
    if (typeof Notification === "undefined") {
      setDesktopNotificationPermission("unsupported");
      return;
    }

    const syncDesktopNotificationPermission = () => {
      setDesktopNotificationPermission(Notification.permission);
    };

    window.addEventListener("focus", syncDesktopNotificationPermission);
    document.addEventListener("visibilitychange", syncDesktopNotificationPermission);

    return () => {
      window.removeEventListener("focus", syncDesktopNotificationPermission);
      document.removeEventListener("visibilitychange", syncDesktopNotificationPermission);
    };
  }, []);

  const dismissToast = useCallback(async (id: string) => {
    const toast = toasts.find((candidate) => candidate.id === id);

    if (toast?.notificationId) {
      const supabase = getSupabaseClient();

      if (supabase) {
        try {
          await markNotificationsRead(supabase, [toast.notificationId]);
          knownUnreadIdsRef.current.delete(toast.notificationId);
        } catch (error) {
          console.error("Failed to mark AssetCare+ notification as read", error);
        }
      }
    }

    setToasts((current) => current.filter((toastItem) => toastItem.id !== id));
  }, [toasts]);

  const pushToast = useCallback((toast: Omit<NotificationToast, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((current) => [...current.slice(-2), { ...toast, id }]);

    if (!toast.persistent) {
      window.setTimeout(() => {
        setToasts((current) => current.filter((toastItem) => toastItem.id !== id));
      }, TOAST_DURATION_MS);
    }
  }, []);

  const playNotificationSound = useCallback(() => {
    if (pathnameRef.current === "/plant-wallboard") return;
    const now = Date.now();

    if (now - lastSoundAtRef.current < SOUND_COOLDOWN_MS) {
      return;
    }

    lastSoundAtRef.current = now;
    const audio = new Audio("/notification.aiff");
    void audio.play().catch(() => {});
  }, []);

  const pushBrowserNotification = useCallback(
    (notification: {
      title: string;
      body: string;
      href?: string;
    }) => {
      if (pathnameRef.current === "/plant-wallboard") return;
      if (typeof window === "undefined" || typeof Notification === "undefined") {
        return;
      }

      if (Notification.permission !== "granted") {
        return;
      }

      void showRelaySystemNotification({
        title: notification.title,
        body: notification.body,
        href: notification.href,
        tag: notification.href ?? notification.title,
      }).catch((error) => {
        console.error("Unable to show AssetCare+ browser notification", error);
      });
    },
    [],
  );

  const refreshPendingTicketCount = useCallback(async (eligibleUser: boolean) => {
    if (pendingCountInFlightRef.current) {
      return pendingCountInFlightRef.current;
    }

    const supabase = getSupabaseClient();

    if (!supabase) {
      return;
    }

    const request = (async () => {
      const { data, count, error } = await supabase
        .from("tickets")
        .select("id, job_number, request_summary, requester_name, created_at", {
          count: "exact",
        })
        .eq("status", "PENDING")
        .order("created_at", { ascending: false })
        .limit(1);

      if (!error) {
        setPendingTicketCount(count ?? 0);

        const latestPendingTicket = ((data ?? [])[0] ?? null) as PendingTicketSummary | null;
        const previousPendingTicketId = latestPendingTicketIdRef.current;
        latestPendingTicketIdRef.current = latestPendingTicket?.id ?? null;

        if (!eligibleUser) {
          pendingTicketsInitializedRef.current = true;
          return;
        }

        if (!pendingTicketsInitializedRef.current) {
          pendingTicketsInitializedRef.current = true;
          return;
        }

        if (
          latestPendingTicket?.id &&
          latestPendingTicket.id !== previousPendingTicketId &&
          !alertedPendingTicketIdsRef.current.has(latestPendingTicket.id)
        ) {
          const title = latestPendingTicket.job_number?.trim()
            ? `New pending job: ${latestPendingTicket.job_number.trim()}`
            : "New pending job received";
          const description =
            latestPendingTicket.request_summary?.trim() ||
            latestPendingTicket.requester_name?.trim() ||
            "A new Stores request is waiting in the pending queue.";

          alertedPendingTicketIdsRef.current.add(latestPendingTicket.id);
          if (alertedPendingTicketIdsRef.current.size > MAX_STORED_TOASTED_NOTIFICATION_IDS) {
            const oldestRememberedId = alertedPendingTicketIdsRef.current.values().next().value;
            if (oldestRememberedId) {
              alertedPendingTicketIdsRef.current.delete(oldestRememberedId);
            }
          }

          pushToast({
            title,
            description,
            href: `/tickets/${latestPendingTicket.id}`,
            variant: "panel",
            persistent: true,
          });
          pushBrowserNotification({
            title,
            body: description,
            href: `/tickets/${latestPendingTicket.id}`,
          });
          playNotificationSound();
          return;
        }
      }
    })().finally(() => {
      pendingCountInFlightRef.current = null;
    });

    pendingCountInFlightRef.current = request;
    return request;
  }, [playNotificationSound, pushBrowserNotification, pushToast]);

  const refreshUrgentTicketReminders = useCallback(async () => {
    const supabase = getSupabaseClient();
    const currentUserDisplayName = currentUserDisplayNameRef.current;

    if (!supabase || !currentUserDisplayName) {
      latestUrgentTicketSignatureRef.current = "";
      urgentRemindersInitializedRef.current = false;
      return;
    }

    const { data, error } = await supabase
      .from("tickets")
      .select(
        "id, job_number, request_summary, requester_name, assigned_to, urgent_flagged_at, updated_at, created_at",
      )
      .eq("is_urgent", true)
      .is("urgent_reminder_dismissed_at", null)
      .in("status", activeTicketStatuses)
      .order("urgent_flagged_at", { ascending: false, nullsFirst: false })
      .limit(25);

    if (error) {
      console.error("Failed to refresh urgent ticket reminders", error);
      return;
    }

    const urgentTickets = ((data ?? []) as UrgentTicketSummary[])
      .filter((ticket) => isLikelySameOperatorName(ticket.assigned_to, currentUserDisplayName))
      .sort((left, right) => {
        const leftTime = new Date(left.urgent_flagged_at ?? left.updated_at ?? left.created_at ?? 0).getTime();
        const rightTime = new Date(right.urgent_flagged_at ?? right.updated_at ?? right.created_at ?? 0).getTime();

        return rightTime - leftTime;
      });

    const nextSignature = urgentTickets
      .map((ticket) =>
        [
          ticket.id,
          ticket.urgent_flagged_at,
          ticket.assigned_to,
        ].join(":"),
      )
      .join("|");
    const previousSignature = latestUrgentTicketSignatureRef.current;

    latestUrgentTicketSignatureRef.current = nextSignature;
    urgentRemindersInitializedRef.current = true;

    if (nextSignature === previousSignature || urgentTickets.length === 0) {
      return;
    }

    const latestUrgentTicket = urgentTickets[0];

    pushToast({
      title: latestUrgentTicket.job_number?.trim()
        ? `Urgent request: ${latestUrgentTicket.job_number.trim()}`
        : "Urgent request assigned",
      description:
        latestUrgentTicket.request_summary?.trim() ||
        latestUrgentTicket.requester_name?.trim() ||
        "An urgent request has been assigned to you.",
      href: latestUrgentTicket.id ? `/tickets/${latestUrgentTicket.id}` : undefined,
      variant: "panel",
      persistent: true,
    });

    pushBrowserNotification({
      title: latestUrgentTicket.job_number?.trim()
        ? `Urgent request: ${latestUrgentTicket.job_number.trim()}`
        : "Urgent request assigned",
      body:
        latestUrgentTicket.request_summary?.trim() ||
        latestUrgentTicket.requester_name?.trim() ||
        "An urgent request has been assigned to you.",
      href: latestUrgentTicket.id ? `/tickets/${latestUrgentTicket.id}` : undefined,
    });

    playNotificationSound();
  }, [playNotificationSound, pushBrowserNotification, pushToast]);

  const syncUnreadNotifications = useCallback(
    async (
      supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
      userId: string,
      adminUser: boolean,
      options?: { showToasts: boolean },
    ) => {
      if (unreadSyncInFlightRef.current) {
        return unreadSyncInFlightRef.current;
      }

      const request = (async () => {
        const unreadNotifications = await fetchUnreadNotifications(supabase, userId);
        const completedNotificationIds = adminUser
          ? new Set<string>()
          : await clearArchivedTicketNotifications(supabase, userId, unreadNotifications);
        const staleAssignmentNotificationIds = unreadNotifications
          .filter((notification) =>
            notification.type === "job_assigned" &&
            Date.now() - new Date(notification.created_at).getTime() > JOB_ASSIGNMENT_MAX_AGE_MS,
          )
          .map((notification) => notification.id);
        if (staleAssignmentNotificationIds.length > 0) {
          await markNotificationsRead(supabase, staleAssignmentNotificationIds);
        }
        const inactiveNotificationIds = new Set([
          ...completedNotificationIds,
          ...staleAssignmentNotificationIds,
        ]);
        const activeUnreadNotifications = unreadNotifications.filter(
          (notification) => !inactiveNotificationIds.has(notification.id) && ((notification.type !== "jcb_health" && notification.type !== "trackunit_health") || adminUser),
        );
        const unreadTaskNotifications = activeUnreadNotifications.filter(
          (notification) => notification.type === "task_assigned",
        );
        const unreadRequesterNotifications = activeUnreadNotifications.filter(
          (notification) =>
            REQUEST_NOTIFICATION_TYPES.has(notification.type) ||
            notification.type === SYSTEM_BROADCAST_TYPE,
        );
        const nextUnreadIds = new Set(activeUnreadNotifications.map((notification) => notification.id));

        // Fleet health stays in the admin inbox and reports, without pop-ups,
        // sounds, desktop alerts or extension notifications.
        const interruptiveNotifications = activeUnreadNotifications.filter(
          (notification) => notification.type !== "jcb_health" && notification.type !== "trackunit_health" && notification.type !== "sign_watch",
        );
        const toastableNotifications = adminUser
          ? interruptiveNotifications.filter(
              (notification) =>
                notification.type === "job_assigned" ||
                notification.type === "new_ticket" ||
                notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE ||
                notification.type === "front_counter_collection" ||
                (notification.type === "jcb_health" || notification.type === "trackunit_health" || notification.type === "sign_watch") ||
                notification.type === SYSTEM_BROADCAST_TYPE,
            )
          : interruptiveNotifications;
        const shouldShowToasts = options?.showToasts && (
          unreadNotificationsInitializedRef.current ||
          toastableNotifications.some(
            (notification) =>
              notification.type === "job_assigned" ||
              notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE ||
              notification.type === "front_counter_collection" ||
              (notification.type === "jcb_health" || notification.type === "trackunit_health" || notification.type === "sign_watch") ||
                notification.type === SYSTEM_BROADCAST_TYPE,
          )
        );
        const extensionNotifications = adminUser
          && options?.showToasts
          && unreadNotificationsInitializedRef.current
          ? interruptiveNotifications.filter(
              (notification) => !knownUnreadIdsRef.current.has(notification.id),
            )
          : [];

        if (adminUser) {
          setToasts((current) => current.filter((toast) => toast.persistent));
        }

        if (shouldShowToasts) {
          const toastedNotificationIds = readToastedNotificationIds(userId);
          const nextToasts = toastableNotifications
            .filter(
              (notification) =>
                !knownUnreadIdsRef.current.has(notification.id) &&
                !toastedNotificationIds.has(notification.id) &&
                !(
                  notification.type === "new_ticket" &&
                  notification.ticket_id &&
                  alertedPendingTicketIdsRef.current.has(notification.ticket_id)
                ) &&
                (
                  unreadNotificationsInitializedRef.current ||
                  notification.type === "job_assigned" ||
                  notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE ||
                  (notification.type === "jcb_health" || notification.type === "trackunit_health" || notification.type === "sign_watch") ||
                notification.type === SYSTEM_BROADCAST_TYPE
                ),
            )
            .sort(
              (left, right) =>
                new Date(left.created_at).getTime() - new Date(right.created_at).getTime(),
            );

          for (const notification of nextToasts) {
            if (notification.type === "new_ticket" && notification.ticket_id) {
              alertedPendingTicketIdsRef.current.add(notification.ticket_id);
            }

            pushToast({
              title: notification.title,
              description: notification.body ?? "New AssetCare+ activity.",
              href:
                notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE
                  ? "/tickets"
                  : notification.type === "job_assigned" && notification.ticket_id
                  ? `/tickets/${notification.ticket_id}`
                  : notification.type === "sign_watch" ? "/fleet/sign-watch" : (notification.type === "jcb_health" || notification.type === "trackunit_health")
          ? (notification.type === "trackunit_health" ? "/reports?tab=fleet&provider=trackunit" : "/reports?tab=fleet")
          : notification.type === "task_assigned"
                  ? "/tasks"
                  : notification.ticket_id
                    ? `/tickets/${notification.ticket_id}`
                    : undefined,
              tone: (notification.type === "sign_watch" || notification.type === "jcb_health" || notification.type === "trackunit_health") ? "default" : "success",
              eyebrow:
                notification.type === "sign_watch" ? "Sign Watch · Fleet" : notification.type === "front_counter_collection"
                  ? "Front Counter Collection"
                  : (notification.type === "jcb_health" || notification.type === "trackunit_health")
                    ? "Fleet Health · Admin"
                    : notification.type === SYSTEM_BROADCAST_TYPE
                    ? "AssetCare+ Announcement"
                    : undefined,
              variant:
                notification.type === "new_ticket" ||
                notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE ||
                notification.type === "front_counter_collection" ||
                (notification.type === "jcb_health" || notification.type === "trackunit_health" || notification.type === "sign_watch") ||
                notification.type === SYSTEM_BROADCAST_TYPE
                  ? "panel"
                  : undefined,
              notificationId: notification.id,
              persistent:
                notification.type === "new_ticket" ||
                notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE ||
                notification.type === "operator_message" ||
                notification.type === "ready_reminder" ||
                notification.type === "ready_for_collection" ||
                notification.type === "front_counter_collection" ||
                notification.type === "job_assigned" ||
                (notification.type === "jcb_health" || notification.type === "trackunit_health" || notification.type === "sign_watch") ||
                notification.type === SYSTEM_BROADCAST_TYPE,
            });
            if (
              notification.type === "new_ticket" ||
              notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE ||
              notification.type === "operator_message" ||
              notification.type === "ready_reminder" ||
              notification.type === "ready_for_collection" ||
              notification.type === "front_counter_collection" ||
              notification.type === "job_assigned" ||
              (notification.type === "jcb_health" || notification.type === "trackunit_health" || notification.type === "sign_watch") ||
                notification.type === SYSTEM_BROADCAST_TYPE
            ) {
              pushBrowserNotification({
                title: notification.title,
                body: notification.body ?? "New AssetCare+ activity.",
                href: notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE ? "/tickets" : notification.type === "sign_watch" ? "/fleet/sign-watch" : (notification.type === "jcb_health" || notification.type === "trackunit_health") ? (notification.type === "trackunit_health" ? "/reports?tab=fleet&provider=trackunit" : "/reports?tab=fleet") : notification.ticket_id ? `/tickets/${notification.ticket_id}` : undefined,
              });
            }
            playNotificationSound();
          }

          rememberToastedNotificationIds(
            userId,
            nextToasts.map((notification) => notification.id),
          );
        }

        for (const notification of extensionNotifications) {
          emitAdminExtensionNotification(notification);
        }

        knownUnreadIdsRef.current = nextUnreadIds;
        unreadNotificationsInitializedRef.current = true;

        if (adminUser) {
          setAdminUnreadCount(activeUnreadNotifications.length);
        } else {
          setRequesterUnreadCount(unreadRequesterNotifications.length);
          try {
            const unreadTasks = await fetchUnreadTaskCount(supabase, userId);
            setTaskUnreadCount(Math.max(unreadTasks, unreadTaskNotifications.length));
          } catch (taskCountError) {
            console.error("Failed to load AssetCare+ unread task count", taskCountError);
            setTaskUnreadCount(unreadTaskNotifications.length);
          }
        }
      })().finally(() => {
        unreadSyncInFlightRef.current = null;
      });

      unreadSyncInFlightRef.current = request;
      return request;
    },
    [playNotificationSound, pushBrowserNotification, pushToast],
  );

  const markPathNotificationsRead = useCallback(
    async (
      supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
      userId: string,
      adminUser: boolean,
      currentPath: string,
    ) => {
      if (pathReadInFlightRef.current) {
        return pathReadInFlightRef.current;
      }

      const shouldMarkRead = adminUser
        ? currentPath === "/admin" ||
          currentPath === "/incidents" ||
          currentPath === "/incidents/closed" ||
          currentPath === "/control" ||
          currentPath === "/completed" ||
          currentPath === "/tickets" ||
          currentPath.startsWith("/tickets/")
        : currentPath === "/tasks" ||
          currentPath.startsWith("/tickets/");

      if (!shouldMarkRead) {
        return;
      }

      const request = (async () => {
        const unreadNotifications = await fetchUnreadNotifications(supabase, userId);

        if (unreadNotifications.length === 0) {
          return;
        }

        const notificationsToMarkRead = adminUser
          ? currentPath === "/tickets"
            ? unreadNotifications.filter((notification) => notification.type === SUPPORT_TICKET_NOTIFICATION_TYPE)
            : unreadNotifications.filter(
              (notification) =>
                notification.type !== "job_assigned" &&
                notification.type !== "sign_watch" &&
                notification.type !== SUPPORT_TICKET_NOTIFICATION_TYPE &&
                notification.type !== SYSTEM_BROADCAST_TYPE,
            )
          : currentPath === "/tasks"
            ? unreadNotifications.filter((notification) => notification.type === "task_assigned")
            : currentPath.startsWith("/tickets/")
              ? unreadNotifications.filter((notification) => REQUEST_NOTIFICATION_TYPES.has(notification.type))
              : unreadNotifications.filter(
                  (notification) =>
                    REQUEST_NOTIFICATION_TYPES.has(notification.type) &&
                    notification.type !== "operator_message" &&
                    notification.type !== "ready_reminder" &&
                    notification.type !== "ready_for_collection",
                );

        if (notificationsToMarkRead.length === 0) {
          return;
        }

        await markNotificationsRead(
          supabase,
          notificationsToMarkRead.map((notification) => notification.id),
        );

        knownUnreadIdsRef.current = new Set(
          unreadNotifications
            .filter(
              (notification) =>
                !notificationsToMarkRead.some((readNotification) => readNotification.id === notification.id),
            )
            .map((notification) => notification.id),
        );

        if (adminUser) {
          setAdminUnreadCount(0);
        } else if (currentPath === "/tasks") {
          setTaskUnreadCount(0);
        } else {
          setRequesterUnreadCount(0);
        }
      })().finally(() => {
        pathReadInFlightRef.current = null;
      });

      pathReadInFlightRef.current = request;
      return request;
    },
    [],
  );

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    isVisibleRef.current = isVisible;
    isIdleRef.current = isIdle;
    isInteractiveRef.current = isInteractive;
  }, [isIdle, isInteractive, isVisible]);

  useEffect(() => {
    const supabase = getSupabaseClient();

    if (!supabase) {
      return;
    }

    let isMounted = true;
    let activeChannel: RealtimeChannel | null = null;
    let pollTimeout: number | null = null;
    let presenceTimeout: number | null = null;
    let sessionControlTimeout: number | null = null;
    let visibilityListener: (() => void) | null = null;

    const stopNotificationWork = async (options?: { invalidate?: boolean }) => {
      if (options?.invalidate) {
        notificationLifecycleVersionRef.current += 1;
      }

      if (activeChannel) {
        await supabase.removeChannel(activeChannel);
        activeChannel = null;
      }

      if (pollTimeout) {
        window.clearTimeout(pollTimeout);
        pollTimeout = null;
      }

      if (presenceTimeout) {
        window.clearTimeout(presenceTimeout);
        presenceTimeout = null;
      }

      if (sessionControlTimeout) {
        window.clearTimeout(sessionControlTimeout);
        sessionControlTimeout = null;
      }

      if (visibilityListener) {
        document.removeEventListener("visibilitychange", visibilityListener);
        visibilityListener = null;
      }

    };

    const clearNotificationState = async () => {
      isAuthenticatedRef.current = false;
      currentUserIdRef.current = null;
      currentUserDisplayNameRef.current = null;
      currentIsAdminRef.current = false;
      latestPendingTicketIdRef.current = null;
      alertedPendingTicketIdsRef.current = new Set();
      pendingTicketsInitializedRef.current = false;
      latestUrgentTicketSignatureRef.current = "";
      urgentRemindersInitializedRef.current = false;
      knownUnreadIdsRef.current = new Set();
      unreadNotificationsInitializedRef.current = false;
      setRequesterUnreadCount(0);
      setAdminUnreadCount(0);
      setPendingTicketCount(0);
      setTaskUnreadCount(0);
      setIsAdmin(false);
      setIsAuthenticated(false);
      setToasts([]);

      await stopNotificationWork({ invalidate: true });
    };

    const setupNotifications = async () => {
      if (notificationSetupInFlightRef.current) {
        return notificationSetupInFlightRef.current;
      }

      const request = (async () => {
      try {
        await stopNotificationWork({ invalidate: true });
        const lifecycleVersion = notificationLifecycleVersionRef.current;

        const { user, isAdmin: adminUser, profile } = await getCurrentUserWithRole(supabase, {
          forceFresh: true,
        });

        if (!isMounted) {
          return;
        }

        if (!user) {
          await clearNotificationState();
          return;
        }

        const receivesPendingTicketAlerts = canReceivePendingJobAlerts(
          adminUser,
          profile?.access_group,
        );

        setIsAuthenticated(true);
        isAuthenticatedRef.current = true;
        setIsAdmin(adminUser);
        currentUserIdRef.current = user.id;
        currentUserDisplayNameRef.current =
          profile?.display_name?.trim() ||
          user.email?.split("@")[0]?.trim() ||
          null;
        currentIsAdminRef.current = adminUser;
        notificationPollFailureCountRef.current = 0;
        presenceFailureCountRef.current = 0;
        sessionControlFailureCountRef.current = 0;

        const syncPresence = async () => {
          if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
            return false;
          }

          if (
            !isInteractiveRef.current ||
            !shouldTrackUserPresence(pathnameRef.current)
          ) {
            return false;
          }

          await upsertUserPresence(supabase, user.id, pathnameRef.current);
          return true;
        };

        const schedulePresenceSync = () => {
          if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
            return;
          }

          const nextDelay = getAdaptivePollDelay(getPresenceHeartbeatMs(), {
            isVisible: isVisibleRef.current,
            isIdle: isIdleRef.current,
            failureCount: presenceFailureCountRef.current,
            maxMs: 20 * 60_000,
          });

          presenceTimeout = window.setTimeout(() => {
            void (async () => {
              try {
                const updatedPresence = await syncPresence();
                if (updatedPresence) {
                  presenceFailureCountRef.current = 0;
                }
              } catch (presenceError) {
                presenceFailureCountRef.current += 1;
                console.error("Failed to update AssetCare+ user presence", presenceError);
                recordAdminHealthEvent("presence", "Failed to update user presence.");
              } finally {
                if (isMounted && notificationLifecycleVersionRef.current === lifecycleVersion) {
                  schedulePresenceSync();
                }
              }
            })();
          }, nextDelay);
        };

        try {
          await syncPresence();
          presenceFailureCountRef.current = 0;
          visibilityListener = () => {
            if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
              return;
            }

            if (document.hidden) {
              return;
            }

            void syncPresence().catch((presenceError) => {
              presenceFailureCountRef.current += 1;
              console.error("Failed to update AssetCare+ user presence", presenceError);
              recordAdminHealthEvent("presence", "Failed to update user presence.");
            });
          };

          document.addEventListener("visibilitychange", visibilityListener);
          schedulePresenceSync();
        } catch (presenceError) {
          presenceFailureCountRef.current += 1;
          console.error("Failed to update AssetCare+ user presence", presenceError);
          recordAdminHealthEvent("presence", "Failed to update user presence.");
        }
        await syncUnreadNotifications(supabase, user.id, adminUser, {
          showToasts: true,
        });

        if (receivesPendingTicketAlerts) {
          await refreshPendingTicketCount(receivesPendingTicketAlerts);
        }

        await refreshUrgentTicketReminders();

        await markPathNotificationsRead(
          supabase,
          user.id,
          adminUser,
          pathnameRef.current,
        );

        const channel = supabase.channel(`relay-live-${user.id}`);
        activeChannel = channel;

        channel.on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          async () => {
            if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
              return;
            }

            await syncUnreadNotifications(supabase, user.id, adminUser, {
              showToasts: true,
            });
          },
        );

        if (receivesPendingTicketAlerts) {
          channel.on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "tickets",
              filter: "status=eq.PENDING",
            },
            async () => {
              if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
                return;
              }

              await refreshPendingTicketCount(receivesPendingTicketAlerts);
            },
          );
        }

        channel.on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "tickets",
          },
          async () => {
            if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
              return;
            }

            await refreshUrgentTicketReminders();
          },
        );

        channel.subscribe((status, error) => {
          if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
            return;
          }

          if (status === "SUBSCRIBED") {
            void syncUnreadNotifications(supabase, user.id, adminUser, {
              showToasts: true,
            });
            if (receivesPendingTicketAlerts) {
              void refreshPendingTicketCount(receivesPendingTicketAlerts);
            }
            void refreshUrgentTicketReminders();
            return;
          }

          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.error("AssetCare+ live Realtime channel degraded", error ?? status);
            recordAdminHealthEvent(
              "notifications",
              `Live notification channel ${status.toLowerCase()}.`,
            );
            void Promise.all([
              syncUnreadNotifications(supabase, user.id, adminUser, {
                showToasts: true,
              }),
              receivesPendingTicketAlerts
                ? refreshPendingTicketCount(receivesPendingTicketAlerts)
                : Promise.resolve(),
              refreshUrgentTicketReminders(),
            ]).catch((syncError) => {
              console.error("Failed to reconcile AssetCare+ activity after Realtime error", syncError);
            });
          }
        });

        const scheduleNotificationSync = () => {
          if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
            return;
          }

          const nextDelay = getAdaptivePollDelay(NOTIFICATION_POLL_INTERVAL_MS, {
            isVisible: isVisibleRef.current,
            isIdle: isIdleRef.current,
            failureCount: notificationPollFailureCountRef.current,
            maxMs: 5 * 60_000,
          });

          pollTimeout = window.setTimeout(() => {
            void (async () => {
              try {
                if (
                  isInteractiveRef.current &&
                  notificationLifecycleVersionRef.current === lifecycleVersion
                ) {
                  await syncUnreadNotifications(supabase, user.id, adminUser, {
                    showToasts: true,
                  });

                  if (receivesPendingTicketAlerts) {
                    await refreshPendingTicketCount(receivesPendingTicketAlerts);
                  }

                  await refreshUrgentTicketReminders();
                }

                notificationPollFailureCountRef.current = 0;
              } catch (pollError) {
                notificationPollFailureCountRef.current += 1;
                console.error("Failed to refresh AssetCare+ notifications", pollError);
                recordAdminHealthEvent("notifications", "Failed to refresh notifications.");
              } finally {
                if (isMounted && notificationLifecycleVersionRef.current === lifecycleVersion) {
                  scheduleNotificationSync();
                }
              }
            })();
          }, nextDelay);
        };

        const scheduleSessionControlCheck = () => {
          if (!isMounted || notificationLifecycleVersionRef.current !== lifecycleVersion) {
            return;
          }

          const nextDelay = getAdaptivePollDelay(SESSION_CONTROL_POLL_INTERVAL_MS, {
            isVisible: isVisibleRef.current,
            isIdle: isIdleRef.current,
            failureCount: sessionControlFailureCountRef.current,
            maxMs: 5 * 60_000,
          });

          sessionControlTimeout = window.setTimeout(() => {
            void (async () => {
              try {
                if (
                  isInteractiveRef.current &&
                  notificationLifecycleVersionRef.current === lifecycleVersion
                ) {
                  const sessionControl = await fetchSessionControlState(supabase, user.id);

                  if (shouldForceLogoutUser(user, sessionControl)) {
                    await supabase.auth.signOut();
                    await clearNotificationState();
                    window.alert("Your AssetCare+ session was ended by an administrator.");
                    window.location.href = "/login";
                    return;
                  }
                }

                sessionControlFailureCountRef.current = 0;
              } catch (sessionControlError) {
                sessionControlFailureCountRef.current += 1;
                console.error("Failed to check AssetCare+ session controls", sessionControlError);
                recordAdminHealthEvent("session_control", "Failed to check session controls.");
              } finally {
                if (isMounted && notificationLifecycleVersionRef.current === lifecycleVersion) {
                  scheduleSessionControlCheck();
                }
              }
            })();
          }, nextDelay);
        };

        scheduleNotificationSync();
        scheduleSessionControlCheck();
      } catch (error) {
        console.error("Failed to initialise notifications", error);
        recordAdminHealthEvent("notifications", "Failed to initialise notification services.");
      }
      })().finally(() => {
        notificationSetupInFlightRef.current = null;
      });

      notificationSetupInFlightRef.current = request;
      return request;
    };

    const setupNotificationsAfterCurrentAttempt = async (expectedUserId: string) => {
      const currentAttempt = notificationSetupInFlightRef.current;

      if (currentAttempt) {
        await currentAttempt.catch(() => {});
      }

      if (!isMounted) {
        return;
      }

      if (
        isAuthenticatedRef.current &&
        currentUserIdRef.current === expectedUserId
      ) {
        return;
      }

      await setupNotifications();
    };

    void setupNotifications();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event: AuthChangeEvent, session: Session | null) => {
        clearCurrentUserWithRoleCache();

        if (!isMounted) {
          return;
        }

        if (!session) {
          void clearNotificationState();
          return;
        }

        if (isAuthenticatedRef.current && currentUserIdRef.current === session.user.id) {
          return;
        }

        // A SIGNED_IN event can arrive while the initial anonymous setup is
        // still resolving. Wait for that attempt to release its lock, then
        // initialise the authenticated notification lifecycle.
        void setupNotificationsAfterCurrentAttempt(session.user.id);
      },
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();

      void stopNotificationWork({ invalidate: true });
    };
  }, [
    markPathNotificationsRead,
    refreshPendingTicketCount,
    refreshUrgentTicketReminders,
    syncUnreadNotifications,
  ]);

  useEffect(() => {
    const supabase = getSupabaseClient();

    if (!supabase || !isAuthenticated) {
      return;
    }

    if (!isInteractive) {
      return;
    }

    let cancelled = false;

    const syncReadState = async () => {
      const userId = currentUserIdRef.current;
      const adminUser = currentIsAdminRef.current;

      if (!userId || cancelled) {
        return;
      }

      await markPathNotificationsRead(supabase, userId, adminUser, pathname);
      if (shouldTrackUserPresence(pathname)) {
        await upsertUserPresence(supabase, userId, pathname);
      }
      await syncUnreadNotifications(supabase, userId, adminUser);
    };

    void syncReadState();

    return () => {
      cancelled = true;
    };
  }, [
    isAdmin,
    isAuthenticated,
    isInteractive,
    markPathNotificationsRead,
    pathname,
    syncUnreadNotifications,
  ]);

  const contextValue = useMemo(
    () => ({
      requesterUnreadCount,
      adminBadgeCount: adminUnreadCount > 0 ? adminUnreadCount : pendingTicketCount,
      taskUnreadCount,
      isAdmin,
      isAuthenticated,
      desktopNotificationPermission,
      toasts,
      dismissToast,
      requestDesktopNotifications,
    }),
    [
      adminUnreadCount,
      dismissToast,
      desktopNotificationPermission,
      isAdmin,
      isAuthenticated,
      pendingTicketCount,
      requesterUnreadCount,
      requestDesktopNotifications,
      taskUnreadCount,
      toasts,
    ],
  );

  return (
    <NotificationContext.Provider value={contextValue}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
