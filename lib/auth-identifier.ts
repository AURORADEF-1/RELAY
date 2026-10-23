const LOCAL_ACCOUNT_DOMAIN = "mlp.local";

export function loginEmailForIdentifier(value: string) {
  const identifier = value.trim().toLowerCase();
  if (!identifier || identifier.includes("@")) return identifier;
  return `${identifier}@${LOCAL_ACCOUNT_DOMAIN}`;
}
