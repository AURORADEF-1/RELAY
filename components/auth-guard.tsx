"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import { recordAdminHealthEvent } from "@/lib/admin-health";
import { isLocalDemoMode } from "@/lib/demo-mode";
import {
  clearCurrentUserWithRoleCache,
  getCurrentUserWithRole,
} from "@/lib/profile-access";
import { getSupabaseClient } from "@/lib/supabase";
import { accessGroupHome, canAccessPath } from "@/lib/access-groups";
import { isAuthSessionError, loginRedirectPath } from "@/lib/auth-session-error";
import "./auth-guard.css";

export function AuthGuard({
  children,
  requiredRole,
}: {
  children: React.ReactNode;
  requiredRole?: "admin" | "front-counter" | "admin-or-front-counter";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isChecking, setIsChecking] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function returnToLogin(reason?: "daily" | "expired") {
      const supabase = getSupabaseClient();
      try {
        await supabase?.auth.signOut({ scope: "local" });
      } catch {
        // A missing server session is already signed out; continue to login.
      }
      clearCurrentUserWithRoleCache();
      const requestedPath = `${window.location.pathname}${window.location.search}`;
      window.location.replace(loginRedirectPath(requestedPath, reason));
    }

    async function checkSession() {
      if (isLocalDemoMode) {
        setIsChecking(false);
        return;
      }

      const supabase = getSupabaseClient();

      if (!supabase) {
        if (!isMounted) {
          return;
        }

        setErrorMessage("Supabase environment variables are not configured.");
        recordAdminHealthEvent("auth", "Supabase environment variables are not configured.");
        setIsChecking(false);
        return;
      }

      try {
        const { user, isAdmin, isFrontCounter, accessGroup, isAccountDisabled, isSessionExpired } = await getCurrentUserWithRole(supabase, {
          forceFresh: true,
        });

        if (!isMounted) {
          return;
        }

        if (!user) {
          await returnToLogin("expired");
          return;
        }

        if (isAccountDisabled || isSessionExpired) {
          if (isAccountDisabled) {
            await supabase.auth.signOut({ scope: "local" });
            clearCurrentUserWithRoleCache();
            window.location.replace(`/login?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}&reason=disabled`);
          } else {
            await returnToLogin("daily");
          }
          return;
        }

        if (accessGroup !== "admin") {
          window.localStorage.removeItem("relay-demo-access-view");
        }
        const previewRole = accessGroup === "admin"
          ? window.localStorage.getItem("relay-demo-access-view")
          : null;
        const effectiveIsAdmin = previewRole
          ? previewRole === "admin"
          : isAdmin;
        const effectiveIsFrontCounter = previewRole
          ? previewRole === "front-counter"
          : isFrontCounter;

        if (!previewRole && accessGroup && !canAccessPath(accessGroup, pathname)) {
          router.replace(accessGroupHome(accessGroup));
          return;
        }

        const groupControlsRoute = !previewRole && accessGroup !== null && accessGroup !== "admin";

        if (!groupControlsRoute && requiredRole === "admin" && !effectiveIsAdmin) {
          router.replace("/");
          return;
        }

        if (!groupControlsRoute && requiredRole === "front-counter" && !effectiveIsFrontCounter) {
          router.replace(effectiveIsAdmin ? "/console" : "/requests");
          return;
        }

        if (
          !groupControlsRoute && requiredRole === "admin-or-front-counter" &&
          !effectiveIsAdmin &&
          !effectiveIsFrontCounter
        ) {
          router.replace("/requests");
          return;
        }

        setIsChecking(false);
      } catch (error) {
        if (!isMounted) {
          return;
        }

        if (isAuthSessionError(error)) {
          await returnToLogin("expired");
          return;
        }

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Failed to verify access.",
        );
        recordAdminHealthEvent("auth", "Failed to verify admin access.");
        setIsChecking(false);
        return;
      }
    }

    checkSession();

    return () => {
      isMounted = false;
    };
  }, [pathname, requiredRole, router]);

  if (errorMessage) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
        {errorMessage}
      </div>
    );
  }

  if (isChecking) {
    return (
      <section className="auth-session-loading" role="status" aria-live="polite" aria-label="Opening AssetCare Plus">
        <div className="auth-session-loading__brand">
          <Image src="/assetcare-plus-logo.png" alt="AssetCare+" width={300} height={72} priority />
          <span>AssetCare+ OPERATIONS</span>
        </div>
        <div className="auth-session-loading__track" aria-hidden="true"><span /></div>
        <p>Opening your workspace…</p>
      </section>
    );
  }

  return <>{children}</>;
}
