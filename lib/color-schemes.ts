export const RELAY_COLOR_SCHEMES = [
  { id: "ocean", name: "AssetCare Ocean", description: "The familiar blue and cyan palette.", swatches: ["#087fc4", "#35b5e9", "#073b5c"] },
  { id: "forest", name: "Forest", description: "Calm greens with a deep evergreen navigation.", swatches: ["#17865c", "#45c692", "#123d32"] },
  { id: "plum", name: "Plum", description: "Aubergine navigation with violet highlights.", swatches: ["#7c4dcc", "#b993f5", "#42245f"] },
  { id: "ember", name: "Ember", description: "Warm copper accents over charcoal surfaces.", swatches: ["#c16a2b", "#eea25f", "#52311f"] },
  { id: "slate", name: "Slate", description: "A restrained graphite and steel-blue scheme.", swatches: ["#52738a", "#8db4ca", "#263b49"] },
  { id: "grey", name: "Grey", description: "A completely neutral monochrome palette.", swatches: ["#666666", "#a3a3a3", "#292929"] },
] as const;

export type RelayColorScheme = (typeof RELAY_COLOR_SCHEMES)[number]["id"];
export type RelayTheme = "light" | "dark";

export function isRelayColorScheme(value: unknown): value is RelayColorScheme {
  return RELAY_COLOR_SCHEMES.some((scheme) => scheme.id === value);
}

export function isRelayTheme(value: unknown): value is RelayTheme {
  return value === "light" || value === "dark";
}

export function defaultAppearanceForAccessGroup(accessGroup: unknown): {
  theme: RelayTheme;
  colorScheme: RelayColorScheme;
} {
  return accessGroup === "fitter"
    ? { theme: "dark", colorScheme: "slate" }
    : { theme: "dark", colorScheme: "ocean" };
}
