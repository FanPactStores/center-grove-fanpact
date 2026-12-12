import { Link, createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CGAccountProblem, CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { cgMyAdminRoleQuery } from "@/lib/cg-account-queries";
import { cgSettingsKey } from "@/lib/cg-settings";
import { CG_DEFAULT_SEASON, dayLabel, type CGLeagueSeason } from "@/lib/cg-summer";
import { cgAdminStoreSettings, cgSaveLeagueSeason, cgSaveStoreSettings } from "@/lib/cg-summer.functions";

const adminSettingsKey = ["cg", "admin-store-settings"] as const;
const adminSettingsQuery = queryOptions({
  queryKey: adminSettingsKey,
  staleTime: 0,
  queryFn: async () => {
    const result = await cgAdminStoreSettings();
    if (!result.ok) throw new Error("This page is for FanPact admins only.");
    return result;
  },
});

export const Route = createFileRoute("/center-grove/_authed/admin/settings")({
  head: () => ({
    meta: [
      { title: "Storefront settings — Center Grove × FanPact" },
      { name: "description", content: "FanPact admin settings for the Center Grove storefront: summer youth leagues, reminder and season dates." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Page-level check only; the server functions check the admin role again themselves.
  beforeLoad: async ({ context }) => {
    const isAdmin = await context.queryClient.fetchQuery(cgMyAdminRoleQuery(context.userId));
    if (!isAdmin) throw redirect({ to: "/center-grove/account" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(adminSettingsQuery),
  errorComponent: SettingsError,
  notFoundComponent: SettingsNotFound,
  component: SettingsPage,
});

function SettingsError({ error }: ErrorComponentProps) {
  return <CGAccountProblem message={error instanceof Error && error.message ? error.message : "Please try again."} />;
}

function SettingsNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

function SettingsPage() {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(adminSettingsQuery);
  const saveSettings = useServerFn(cgSaveStoreSettings);
  const [reminder, setReminder] = useState(data.settings.summerReminderDate);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const on = data.settings.leaguesEnabled;

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: adminSettingsKey }),
      // Every Center Grove page reads the same settings.
      queryClient.invalidateQueries({ queryKey: cgSettingsKey }),
    ]);
  const save = useMutation({
    mutationFn: (input: { leaguesEnabled: boolean; summerReminderDate: string }) => saveSettings({ data: input }),
    onMutate: () => {
      setError(null);
      setNote(null);
    },
    onError: (e) => setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
    onSuccess: (result) => {
      if (!result.ok) return setError("This page is for FanPact admins only.");
      const moved = result.moved;
      setNote(
        moved && moved.designations + moved.children > 0
          ? `Saved. Moved ${moved.designations} family designation${moved.designations === 1 ? "" : "s"} to the Center Grove Education Foundation and ${moved.children} child${moved.children === 1 ? "" : "ren"}'s 20% back to the school choice. Each family sees a notice on its dashboard.`
          : "Saved.",
      );
      void refresh();
    },
  });

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow="FanPact admin"
      title="Storefront settings"
      intro="Settings for the Center Grove storefront."
    >
      <Link to="/center-grove/account" className="text-sm font-semibold underline">
        ← My account
      </Link>
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      {note ? <CGNotice tone="success">{note}</CGNotice> : null}

      <CGCard title="Summer youth leagues">
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={on}
            disabled={save.isPending}
            onChange={(e) => save.mutate({ leaguesEnabled: e.target.checked, summerReminderDate: data.settings.summerReminderDate })}
            data-testid="cg-leagues-switch"
          />
          <span>
            <span className="block font-semibold">Summer youth leagues on this storefront</span>
            <span className="block text-muted-foreground">
              {on
                ? "On: the Summer Youth Leagues page, the home card, the Leagues link, league choices and the summer reminder are shown."
                : "Off: everything about summer leagues is hidden, and family choices that pointed to a league were moved to the Center Grove Education Foundation (a child's 20% back to the child's school choice). Orders already placed keep their recorded designee."}
            </span>
          </span>
        </label>
      </CGCard>

      <CGCard title="Summer reminder date">
        <form
          className="space-y-3"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            save.mutate({ leaguesEnabled: on, summerReminderDate: reminder });
          }}
        >
          <p className="text-sm text-muted-foreground">
            From this day, payout guardians of verified children are asked whether their child is playing in a summer
            league. The same day is used every year until you change it.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cg-reminder-date">Summer reminder date</Label>
              <Input id="cg-reminder-date" type="date" value={reminder} onChange={(e) => setReminder(e.target.value)} required />
            </div>
            <Button type="submit" disabled={save.isPending || !reminder} style={cgButtonStyle}>
              {save.isPending ? "Saving…" : "Save date"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Now: {dayLabel(data.settings.summerReminderDate)}, every year.</p>
        </form>
      </CGCard>

      <CGCard title="League season dates">
        <p className="mb-4 text-sm text-muted-foreground">
          A summer switch lasts until the league's season ends, then the child's 20% goes back to the school choice.
          "Do this automatically every summer" switches again on the season's first day. The same days are used every year.
        </p>
        <ul className="divide-y divide-border">
          {data.settings.leagues.map((league) => (
            <SeasonRow key={league.slug} league={league} onSaved={refresh} />
          ))}
        </ul>
      </CGCard>

      <CGCard title={`Summer switches in ${data.year}`}>
        <p className="mb-3 text-sm text-muted-foreground">
          How many children were switched to each league this year. Counts only; demo accounts are left out.
        </p>
        <dl className="divide-y divide-border" data-testid="cg-summer-switch-counts">
          {data.switches.map((s) => (
            <div key={s.slug} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 text-sm">
              <dt className="min-w-0 truncate">{s.name}</dt>
              <dd className="font-semibold">{s.children}</dd>
            </div>
          ))}
        </dl>
      </CGCard>
    </CGPageShell>
  );
}

function SeasonRow({ league, onSaved }: { league: CGLeagueSeason; onSaved: () => Promise<unknown> }) {
  const saveSeason = useServerFn(cgSaveLeagueSeason);
  const [start, setStart] = useState(league.seasonStart ?? CG_DEFAULT_SEASON.start);
  const [end, setEnd] = useState(league.seasonEnd ?? CG_DEFAULT_SEASON.end);
  const [state, setState] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const save = useMutation({
    mutationFn: () => saveSeason({ data: { slug: league.slug, seasonStart: start, seasonEnd: end } }),
    onMutate: () => setState(null),
    onError: (e) => setState({ tone: "error", text: e instanceof Error && e.message ? e.message : "Something went wrong." }),
    onSuccess: (result) => {
      if (result.ok) {
        setState({ tone: "success", text: "Saved." });
        void onSaved();
      } else {
        setState({
          tone: "error",
          text: result.reason === "order" ? "The season must end after it starts." : "We couldn't save those dates.",
        });
      }
    },
  });
  const id = `cg-season-${league.slug}`;
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0">
      <div className="text-sm font-semibold">{league.name}</div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-start`}>Season starts</Label>
          <Input id={`${id}-start`} type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-end`}>Season ends</Label>
          <Input id={`${id}-end`} type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
        </div>
        <Button type="submit" variant="outline" disabled={save.isPending || !start || !end}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </form>
      {state ? <CGNotice tone={state.tone}>{state.text}</CGNotice> : null}
    </li>
  );
}
