export function isAuthSessionError(error: unknown) {
  if (!error || typeof error !== "object") return false;

  const candidate = error as { message?: unknown; name?: unknown; status?: unknown; code?: unknown };
  const message = typeof candidate.message === "string" ? candidate.message.toLowerCase() : "";
  const name = typeof candidate.name === "string" ? candidate.name.toLowerCase() : "";
  const code = typeof candidate.code === "string" ? candidate.code.toLowerCase() : "";

  return candidate.status === 401 ||
    name.includes("authsessionmissing") ||
    code === "refresh_token_not_found" ||
    message.includes("auth session missing") ||
    message.includes("session missing") ||
    message.includes("refresh token not found") ||
    message.includes("invalid refresh token") ||
    message.includes("jwt expired") ||
    message.includes("invalid jwt");
}

export function loginRedirectPath(pathname: string, reason?: "daily" | "expired") {
  const params = new URLSearchParams({ next: pathname || "/" });
  if (reason) params.set("reason", reason);
  return `/login?${params.toString()}`;
}
