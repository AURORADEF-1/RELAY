"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  defaultAppearanceForAccessGroup,
  isRelayColorScheme,
  isRelayTheme,
  type RelayColorScheme,
  type RelayTheme,
} from "@/lib/color-schemes";
import { getSupabaseClient } from "@/lib/supabase";

type ThemeContextValue = {
  theme: RelayTheme;
  setTheme: (theme: RelayTheme) => void;
  colorScheme: RelayColorScheme;
  setColorScheme: (scheme: RelayColorScheme) => void;
};

// Version the preference key so this release resets every existing session to
// the new product default once. Choices made after the release remain sticky.
const THEME_STORAGE_KEY = "relay-theme-v2";
const COLOR_SCHEME_STORAGE_KEY = "relay-color-scheme-v1";

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  setTheme: () => {},
  colorScheme: "ocean",
  setColorScheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<RelayTheme>("dark");
  const [colorScheme, setColorSchemeState] = useState<RelayColorScheme>("ocean");

  useEffect(() => {
    let isMounted = true;
    const timer = window.setTimeout(async () => {
      const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      const storedScheme = window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
      let nextTheme: RelayTheme = isRelayTheme(storedTheme) ? storedTheme : "dark";
      let nextScheme: RelayColorScheme = isRelayColorScheme(storedScheme) ? storedScheme : "ocean";

      const supabase = getSupabaseClient();
      if (supabase) {
        const { data } = await supabase.auth.getUser();
        const metadata = data.user?.user_metadata;
        const hasAccountTheme = isRelayTheme(metadata?.relay_theme);
        const hasAccountScheme = isRelayColorScheme(metadata?.relay_color_scheme);

        if (hasAccountTheme) nextTheme = metadata.relay_theme;
        if (hasAccountScheme) nextScheme = metadata.relay_color_scheme;

        if (data.user && (!hasAccountTheme || !hasAccountScheme)) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("access_group")
            .eq("id", data.user.id)
            .maybeSingle();
          const defaults = defaultAppearanceForAccessGroup(profile?.access_group);
          if (!hasAccountTheme) nextTheme = defaults.theme;
          if (!hasAccountScheme) nextScheme = defaults.colorScheme;

          if (profile?.access_group === "fitter") {
            void supabase.auth.updateUser({
              data: {
                ...(!hasAccountTheme ? { relay_theme: nextTheme } : {}),
                ...(!hasAccountScheme ? { relay_color_scheme: nextScheme } : {}),
              },
            });
          }
        }
      }

      if (isMounted) {
        setThemeState(nextTheme);
        setColorSchemeState(nextScheme);
        window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, nextScheme);
      }
    }, 0);

    return () => {
      isMounted = false;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.colorScheme = colorScheme;
  }, [colorScheme, theme]);

  function setTheme(nextTheme: RelayTheme) {
    setThemeState(nextTheme);
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    const supabase = getSupabaseClient();
    if (supabase) void supabase.auth.updateUser({ data: { relay_theme: nextTheme } });
  }

  function setColorScheme(nextScheme: RelayColorScheme) {
    setColorSchemeState(nextScheme);
    window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, nextScheme);
    document.documentElement.dataset.colorScheme = nextScheme;
    const supabase = getSupabaseClient();
    if (supabase) void supabase.auth.updateUser({ data: { relay_color_scheme: nextScheme } });
  }

  const value = useMemo(
    () => ({ theme, setTheme, colorScheme, setColorScheme }),
    [colorScheme, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useRelayTheme() {
  return useContext(ThemeContext);
}
