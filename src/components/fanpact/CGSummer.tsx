import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { catalogLeagues, childShareLabel, programTeams, type CGCatalog } from "@/lib/cg-account-queries";
import type { CGChildDTO } from "@/lib/cg-account-shared";
import { useCGSession } from "@/lib/cg-auth";
import { useCGSettings } from "@/lib/cg-settings";
import {
  CG_SUMMER_AUTO_LABEL,
  CG_SUMMER_NO_THANKS_LABEL,
  CG_SUMMER_SWITCH_LABEL,
  activeSummerLeague,
  dayLabel,
  nextSeasonEnd,
  summerReminderDue,
  summerReminderTitle,
} from "@/lib/cg-summer";
import {
  cgLeaguesOffNotices,
  cgMarkLeaguesOffNoticesSeen,
  cgSetSummerAuto,
  cgSummerNoThanks,
  cgSummerSwitch,
} from "@/lib/cg-summer.functions";
import { CGNotice, cgButtonStyle } from "./CGAccountUI";
import { cgSelectClass } from "./CGChildSchoolForm";

const PROBLEM: Record<string, string> = {
  not_found: "We couldn't find that child on your account.",
  leagues_off: "Summer youth leagues aren't available right now.",
  league: "That league isn't available. Please pick another.",
  team: "That team isn't available. Please pick another.",
};

/**
 * The end-of-school-year reminder, one per child, and (during a summer switch)
 * where the 20% goes until the season ends, with "Do this automatically every summer".
 */
export function CGChildSummer({ child, catalog }: { child: CGChildDTO; catalog: CGCatalog }) {
  const queryClient = useQueryClient();
  const { settings, show, today } = useCGSettings();
  const switchFn = useServerFn(cgSummerSwitch);
  const noThanksFn = useServerFn(cgSummerNoThanks);
  const autoFn = useServerFn(cgSetSummerAuto);
  const leagues = catalogLeagues(catalog).filter((l) => settings.leagues.some((x) => x.slug === l.slug));
  const [league, setLeague] = useState(leagues[0]?.slug ?? "");
  const [team, setTeam] = useState("");
  const [auto, setAuto] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = `cg-summer-${child.id}`;

  const done = (result: { ok: boolean; reason?: string }, text: string) => {
    if (!result.ok) return setError(PROBLEM[result.reason ?? ""] ?? "Something went wrong. Please try again.");
    setMessage(text);
    void queryClient.invalidateQueries({ queryKey: ["cg", "me"] });
  };
  const options = {
    onMutate: () => {
      setError(null);
      setMessage(null);
    },
    onError: (e: unknown) => setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
  };
  const switchNow = useMutation({
    ...options,
    mutationFn: () => switchFn({ data: { childId: child.id, leagueSlug: league, teamSlug: team || null, auto } }),
    onSuccess: (result) =>
      done(
        result,
        result.ok && result.until
          ? `Done. ${child.firstName}'s 20% goes to the league until ${dayLabel(result.until)}, then back to ${child.firstName}'s school choice.`
          : "Saved.",
      ),
  });
  const noThanks = useMutation({
    ...options,
    mutationFn: () => noThanksFn({ data: { childId: child.id } }),
    onSuccess: (result) => done(result, `No problem. ${child.firstName}'s 20% stays with ${child.firstName}'s school choice.`),
  });
  const setEverySummer = useMutation({
    ...options,
    mutationFn: (next: boolean) => autoFn({ data: { childId: child.id, auto: next } }),
    onSuccess: (result, next) =>
      done(result, next ? `${child.firstName} will be switched to the league every summer.` : "Automatic summer switch turned off."),
  });

  if (!show.reminder || !child.payoutGuardian || child.status !== "verified") return null;
  const active = activeSummerLeague(child, today, settings);
  const due = summerReminderDue(child, today, settings);
  const season = settings.leagues.find((l) => l.slug === league);
  // "Every summer" stays visible while a league is remembered for it, even between summers.
  const remembered = !active && child.summerAuto && child.summerLeagueSlug
    ? settings.leagues.find((l) => l.slug === child.summerLeagueSlug)
    : undefined;
  const busy = switchNow.isPending || noThanks.isPending || setEverySummer.isPending;
  if (!active && !due && !remembered && !message && !error) return null;

  const autoBox = (checked: boolean, onChange: (next: boolean) => void) => (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} disabled={busy} onChange={(e) => onChange(e.target.checked)} />
      {CG_SUMMER_AUTO_LABEL}
    </label>
  );

  return (
    <div className="space-y-3" data-testid="cg-child-summer">
      {message ? <CGNotice tone="success">{message}</CGNotice> : null}
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      {active && child.summerUntil ? (
        <div className="space-y-1 rounded-md border border-border p-3 text-sm" data-testid="cg-summer-active">
          <p>
            <span className="font-semibold">Summer switch:</span> {child.firstName}'s 20% goes to{" "}
            {childShareLabel(catalog, child, { today, settings })} until {dayLabel(child.summerUntil)}, then back to{" "}
            {childShareLabel(catalog, child)}.
          </p>
          {autoBox(child.summerAuto, (next) => setEverySummer.mutate(next))}
        </div>
      ) : null}
      {remembered ? (
        <div className="rounded-md border border-border p-3 text-sm">
          <p className="text-muted-foreground">
            {child.firstName}'s 20% switches to {remembered.name} when its season starts.
          </p>
          {autoBox(true, (next) => setEverySummer.mutate(next))}
        </div>
      ) : null}
      {due && leagues.length > 0 ? (
        <CGNotice>
          <div className="space-y-3" data-testid="cg-summer-reminder">
            <p className="font-semibold">{summerReminderTitle(child.firstName)}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-league`}>League</Label>
                <select
                  id={`${id}-league`}
                  value={league}
                  onChange={(e) => {
                    setLeague(e.target.value);
                    setTeam("");
                  }}
                  className={cgSelectClass}
                >
                  {leagues.map((l) => (
                    <option key={l.slug} value={l.slug}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-team`}>Team (if known)</Label>
                <select id={`${id}-team`} value={team} onChange={(e) => setTeam(e.target.value)} className={cgSelectClass}>
                  <option value="">Not sure yet - the whole league</option>
                  {programTeams(catalog, league).map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {season ? (
              <p className="text-xs">
                Until {dayLabel(nextSeasonEnd(season, today))}; then {child.firstName}'s 20% goes back to{" "}
                {childShareLabel(catalog, child)}.
              </p>
            ) : null}
            {autoBox(auto, setAuto)}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || !league} style={cgButtonStyle} onClick={() => switchNow.mutate()}>
                {switchNow.isPending ? "Saving…" : CG_SUMMER_SWITCH_LABEL}
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => noThanks.mutate()}>
                {CG_SUMMER_NO_THANKS_LABEL}
              </Button>
            </div>
          </div>
        </CGNotice>
      ) : null}
    </div>
  );
}

/**
 * The one-time notice after summer leagues were switched off and a choice was
 * moved: the family's own designation (`childId` null) or one child's 20%.
 * Shown once: it is marked as seen as soon as it is on screen, and stays for this visit.
 */
export function CGLeaguesOffNotice({ childId }: { childId: string | null }) {
  const { session } = useCGSession();
  const userId = session?.user.id ?? null;
  const load = useServerFn(cgLeaguesOffNotices);
  const markSeen = useServerFn(cgMarkLeaguesOffNoticesSeen);
  const { data } = useQuery({
    queryKey: ["cg", "leagues-off-notices", userId],
    enabled: userId !== null,
    queryFn: () => load(),
    // Read once per visit: the notice must not vanish while the family is reading it.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const notice = data?.find((n) => n.childId === childId);
  const marked = useRef<string | null>(null);
  const key = notice?.ids.join(",") ?? null;
  useEffect(() => {
    if (!notice || !key || marked.current === key) return;
    marked.current = key;
    // If this fails, the notice simply shows again on the next visit.
    markSeen({ data: { ids: notice.ids } }).catch(() => {
      marked.current = null;
    });
  }, [notice, key, markSeen]);
  if (!notice) return null;
  return (
    <CGNotice>
      <span data-testid="cg-leagues-off-notice">{notice.text}</span>
    </CGNotice>
  );
}
