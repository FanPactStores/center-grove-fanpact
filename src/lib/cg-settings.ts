import { useEffect, useState } from "react";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { cgStoreSettings } from "./cg-summer.functions";
import { CG_SETTINGS_UNKNOWN, centralDate, leagueElements } from "./cg-summer";

export const cgSettingsKey = ["cg", "store-settings"] as const;

/** The storefront settings for every Center Grove page. A failed read shows nothing about leagues. */
export const cgSettingsQuery = queryOptions({
  queryKey: cgSettingsKey,
  staleTime: 60_000,
  queryFn: async () => {
    try {
      return await cgStoreSettings();
    } catch {
      return { settings: CG_SETTINGS_UNKNOWN, today: "" };
    }
  },
});

/**
 * The settings, which league elements show, and today's date in Center Grove.
 * The first render uses the server's date; it then follows this device.
 */
export function useCGSettings() {
  const { data } = useSuspenseQuery(cgSettingsQuery);
  const [today, setToday] = useState(data.today);
  useEffect(() => setToday(centralDate(Date.now())), []);
  return {
    settings: data.settings,
    show: leagueElements(data.settings),
    today: today || centralDate(Date.now()),
    /** True only when the settings were really read and say leagues are off (a failed read hides leagues but moves nothing). */
    leaguesOff: data.today !== "" && data.settings.leaguesEnabled === false,
  };
}
