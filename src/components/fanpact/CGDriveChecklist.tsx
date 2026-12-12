import { useCGSettings } from "@/lib/cg-settings";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cgChildCanEarn } from "@/lib/cg-account-shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { usd } from "@/lib/format";
import {
  CGEF_NAME,
  cgCatalogQuery,
  cgMeQuery,
  childShareLabel, mePeople } from "@/lib/cg-account-queries";
import { cgDesignationFromChoice } from "@/lib/cg-designation";
import {
  applyHousehold,
  clampHousehold,
  clearSuggested,
  describeHousehold,
  driveMinimumProgress,
  driveTotals,
  groupDriveCatalog,
  subcategorySuggestedQty,
  CG_DRIVE_DEFAULT_HOUSEHOLD,
  CG_DRIVE_MINIMUM,
  CG_DRIVE_SECTIONS,
  CG_DRIVE_SKIP_OPTIONS,
  type CGDriveHousehold,
  type CGDriveItem,
  type CGDriveSection,
} from "@/lib/cg-drive-list";
import type { CGDriveCatalogProduct } from "@/lib/cg-drive-products";
import {
  cgDriveBenchmarksQuery,
  cgDriveListKey,
  cgDriveListQuery,
  cgDriveProductsQuery,
  saveDriveList,
  type CGDriveList,
} from "@/lib/cg-drive-queries";
import { useCGDrive } from "@/lib/cg-drive-status";
import { CGNotice, cgButtonStyle } from "./CGAccountUI";
import { CGDriveClosedList } from "./CGDriveClosed";
import { CGDriveSegmentBlock, CGDriveStepper } from "./CGDriveSegment";

type SaveState = "idle" | "saving" | "saved" | "error";

/** Saves run one after another per family, across screens, so a later screen waits for an earlier screen's save. */
const saveChains = new Map<string, Promise<void>>();

/**
 * The family's list, kept in step with the database: every change shows at
 * once and is saved a moment later, in order, so it survives devices and visits.
 */
export function useDriveList(userId: string) {
  const queryClient = useQueryClient();
  const listQuery = useQuery(cgDriveListQuery(userId));
  const [list, setList] = useState<CGDriveList | null>(null);
  const current = useRef<CGDriveList | null>(null);
  const pending = useRef<CGDriveList | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");

  useEffect(() => {
    if (listQuery.data && current.current === null) {
      current.current = listQuery.data;
      setList(listQuery.data);
    }
  }, [listQuery.data]);

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const queued = (saveChains.get(userId) ?? Promise.resolve()).then(async () => {
      const next = pending.current;
      if (!next?.household) return;
      pending.current = null;
      setSaveState("saving");
      try {
        await saveDriveList(userId, next.household, next.items);
        queryClient.setQueryData(cgDriveListKey(userId), next);
        if (!pending.current) setSaveState("saved");
      } catch {
        pending.current ??= next;
        setSaveState("error");
      }
    });
    saveChains.set(userId, queued);
    return queued;
  }, [queryClient, userId]);

  const commit = useCallback(
    (next: CGDriveList) => {
      current.current = next;
      pending.current = next;
      setList(next);
      // The next screen (review) must open on the latest list, even before the save lands.
      queryClient.setQueryData(cgDriveListKey(userId), next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 500);
    },
    [flush, queryClient, userId],
  );

  // Leaving the page (or the tab) saves whatever is still waiting.
  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      void flush();
    };
  }, [flush]);

  return { list, commit, flush, saveState, loadError: listQuery.isError, reload: listQuery.refetch, current };
}

export type CGDriveContribution = { child: { firstName: string; team: string } | null; designee: string };

/** Who the family's contributions go to: their child and the child's school, or their designee. */
export function useDriveContribution(): { ready: boolean; contribution: CGDriveContribution } {
  const meQuery = useQuery(cgMeQuery);
  const catalogQuery = useQuery(cgCatalogQuery);
  const { settings, today } = useCGSettings();
  const contribution = useMemo((): CGDriveContribution => {
    const summer = { today, settings };
    const me = meQuery.data;
    const catalog = catalogQuery.data;
    if (!me || !catalog) return { child: null, designee: CGEF_NAME };
    if (me.designation?.type === "child") {
      const child = me.children.find((c) => c.id === me.designation?.targetId && cgChildCanEarn(c));
      if (child) {
        return {
          // The 20% goes to the child's school (the foundation for a Student-only child or until a school is chosen).
          child: { firstName: child.firstName, team: childShareLabel(catalog, child, summer) },
          designee: "",
        };
      }
      // Someone else's student this account supports: the same 80/20, without the school's details.
      const student = me.students.find((s) => s.id === me.designation?.targetId);
      if (student) return { child: { firstName: student.firstName, team: student.shareName }, designee: "" };
      return { child: null, designee: CGEF_NAME };
    }
    // Worded exactly like the green bar.
    return { child: null, designee: cgDesignationFromChoice(me.designation, mePeople(me)).name };
  }, [meQuery.data, catalogQuery.data, today, settings]);
  return { ready: meQuery.data !== undefined && catalogQuery.data !== undefined, contribution };
}

const SKIP_LABEL: Record<(typeof CG_DRIVE_SKIP_OPTIONS)[number], string> = {
  Baby: "Baby",
  "Coffee & Tea": "Coffee & Tea",
  "Hair Color": "Hair Color",
  Cosmetics: "Cosmetics",
};

function HouseholdStep({
  initial,
  benchmarks,
  isFirstTime,
  onSubmit,
}: {
  initial: CGDriveHousehold;
  benchmarks: Record<string, number>;
  isFirstTime: boolean;
  onSubmit: (household: CGDriveHousehold) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<CGDriveHousehold>) => setDraft((d) => clampHousehold({ ...d, ...patch }));

  // The sections the family keeps, added together; hidden until the owner supplies figures.
  const average = CG_DRIVE_SECTIONS.reduce(
    (sum, section) => sum + (draft.skip.includes(section) ? 0 : (benchmarks[section] ?? 0)),
    0,
  );

  return (
    <div className="space-y-6">
      {average > 0 ? (
        <p className="text-base font-semibold" data-testid="cg-drive-average">
          The average family spends about {usd(average)} a quarter on these products.
        </p>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-2xl tracking-tight">Your household</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          We use this to suggest quantities for a full quarter. You can change it any time.
        </p>
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <span className="text-base font-semibold">Adults</span>
            <CGDriveStepper label="adults" value={draft.adults} min={1} max={12} onChange={(adults) => set({ adults })} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <span className="text-base font-semibold">Children</span>
            <CGDriveStepper
              label="children"
              value={draft.children}
              min={0}
              max={12}
              onChange={(children) => set({ children })}
            />
          </div>
          <label className="flex min-h-10 items-center gap-3 text-base">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={draft.baby}
              onChange={(e) => set({ baby: e.target.checked })}
            />
            A baby in diapers
          </label>
          <label className="flex min-h-10 items-center gap-3 text-base">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={draft.teen}
              onChange={(e) => set({ teen: e.target.checked })}
            />
            A teen
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-2xl tracking-tight">Skip sections we don't need</h2>
        <div className="mt-4 space-y-1">
          {CG_DRIVE_SKIP_OPTIONS.map((key) => {
            const id = `cg-drive-skip-${key.replace(/[^a-z]/gi, "").toLowerCase()}`;
            const on = draft.skip.includes(key);
            return (
              <div key={key} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <label htmlFor={id} className="text-base">
                  Skip {SKIP_LABEL[key]}
                </label>
                <Switch
                  id={id}
                  checked={on}
                  onCheckedChange={(checked) =>
                    set({ skip: checked ? [...draft.skip, key] : draft.skip.filter((s) => s !== key) })
                  }
                />
              </div>
            );
          })}
        </div>
      </section>

      <Button style={cgButtonStyle} size="lg" className="w-full sm:w-auto" onClick={() => onSubmit(draft)}>
        {isFirstTime ? "Build my list" : "Update my list"}
      </Button>
    </div>
  );
}

function StepProgress({
  sections,
  index,
  onStep,
}: {
  sections: CGDriveSection[];
  index: number;
  onStep: (step: number) => void;
}) {
  const name = sections[index]?.name ?? "";
  return (
    <nav aria-label="Checklist sections" className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">
          Step {index + 1} of {sections.length} · {name}
        </p>
        <button type="button" className="shrink-0 text-sm font-semibold underline" onClick={() => onStep(0)}>
          Edit household
        </button>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Checklist progress"
        aria-valuemin={1}
        aria-valuemax={sections.length}
        aria-valuenow={index + 1}
      >
        <div
          className="h-full rounded-full transition-[width]"
          style={{ width: `${((index + 1) / sections.length) * 100}%`, background: "var(--brand-accent)" }}
        />
      </div>
      <ol className="hidden flex-wrap gap-2 pt-1 sm:flex">
        {sections.map((s, i) => (
          <li key={s.name}>
            <button
              type="button"
              aria-current={i === index ? "step" : undefined}
              onClick={() => onStep(i + 1)}
              className="rounded-full border px-3 py-1 text-xs font-semibold"
              style={
                i === index
                  ? { ...cgButtonStyle, borderColor: "var(--brand)" }
                  : { borderColor: "var(--border)", opacity: i < index ? 1 : 0.7 }
              }
            >
              {s.name}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function BottomBar({
  items,
  products,
  userReady,
  contribution,
  lockedMessage,
}: {
  items: CGDriveItem[];
  products: CGDriveCatalogProduct[];
  userReady: boolean;
  /** "Ordering opens January 7." before the drive opens. */
  lockedMessage: string | null;
  contribution: { child: { firstName: string; team: string } | null; designee: string };
}) {
  const totals = driveTotals(items, products, contribution.child ? "child" : "alliance");
  const progress = driveMinimumProgress(totals.subtotal);
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
      role="region"
      aria-label="Your list so far"
      data-testid="cg-drive-bar"
    >
      <div className="mx-auto max-w-3xl space-y-2 px-4 py-3 lg:px-8">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <p className="min-w-0 text-base font-semibold" data-testid="cg-drive-bar-totals">
            {totals.count} {totals.count === 1 ? "item" : "items"} · {usd(totals.subtotal)}
          </p>
          <Button asChild size="sm" style={cgButtonStyle} className="shrink-0">
            <Link to="/center-grove/pantry-drive/review">Review my list</Link>
          </Button>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div
            className="h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={`Progress to the ${usd(CG_DRIVE_MINIMUM)} minimum`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.fraction * 100)}
          >
            <div
              className="h-full rounded-full transition-[width]"
              style={{
                width: `${progress.fraction * 100}%`,
                background: progress.reached ? "var(--community)" : "var(--brand-accent)",
              }}
            />
          </div>
          <span className="shrink-0 text-xs font-semibold" data-testid="cg-drive-bar-minimum">
            {progress.reached ? "Minimum reached" : `${usd(progress.remaining)} to go`}
          </span>
        </div>
        {lockedMessage ? (
          <p className="text-xs font-semibold" data-testid="cg-drive-bar-locked">
            {lockedMessage}
          </p>
        ) : null}
        {userReady ? (
          <p className="text-xs text-muted-foreground" data-testid="cg-drive-bar-contribution">
            {contribution.child
              ? `${usd(totals.toChild)} to ${contribution.child.firstName} - ${usd(totals.toTeam)} to ${contribution.child.team}`
              : `${usd(totals.toDesignee)} to ${contribution.designee}`}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function CGDriveChecklist({
  userId,
  step,
  onStep,
  householdHint,
  firstTimeHint,
}: {
  userId: string;
  step: number;
  onStep: (step: number) => void;
  /** Adults and kids chosen on the home page; they prefill the household step. */
  householdHint?: { adults?: number; children?: number };
  /** The same numbers kept with a new account; used only until the family has saved a household. */
  firstTimeHint?: { adults?: number; children?: number };
}) {
  const navigate = useNavigate();
  const productsQuery = useQuery(cgDriveProductsQuery);
  const benchmarksQuery = useQuery(cgDriveBenchmarksQuery);
  const { list, commit, flush, saveState, loadError, reload, current } = useDriveList(userId);

  const products = useMemo(() => (productsQuery.data ?? []).filter((p) => p.active), [productsQuery.data]);
  const benchmarks = benchmarksQuery.data ?? {};
  const household = list?.household ?? null;
  const sections = useMemo(() => (household ? groupDriveCatalog(products, household) : []), [products, household]);

  const sectionIndex = household ? Math.min(Math.max(step, 0), sections.length) - 1 : -1;
  const section = sectionIndex >= 0 ? sections[sectionIndex] : undefined;

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [sectionIndex]);

  const { contribution, ready: contributionReady } = useDriveContribution();
  const { ordering } = useCGDrive();

  if (loadError || productsQuery.isError) {
    return (
      <div className="space-y-3">
        <CGNotice tone="error">We couldn't load your Pantry Drive list. Please try again.</CGNotice>
        <Button
          variant="outline"
          onClick={() => {
            void reload();
            void productsQuery.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (!list || !productsQuery.data) {
    return <p className="text-sm text-muted-foreground">Loading your list…</p>;
  }

  // Closed: the list can be read, not changed.
  if (!ordering.canEditList) {
    return <CGDriveClosedList message={ordering.message ?? ""} items={list.items} products={products} />;
  }

  const update = (change: (items: CGDriveItem[]) => CGDriveItem[]) => {
    const now = current.current;
    if (!now?.household) return;
    commit({ household: now.household, items: change(now.items) });
  };

  const goNext = () => {
    if (sectionIndex + 1 < sections.length) onStep(sectionIndex + 2);
    else void flush().then(() => navigate({ to: "/center-grove/pantry-drive/review" }));
  };

  const hasSuggestions = list.items.some((i) => i.suggested);

  return (
    <div className="space-y-6 pb-36">
      {saveState === "error" ? (
        <CGNotice tone="error">
          We couldn't save your latest changes.{" "}
          <button type="button" className="font-semibold underline" onClick={() => void flush()}>
            Try again
          </button>
        </CGNotice>
      ) : null}

      {!household || !section ? (
        <HouseholdStep
          initial={clampHousehold({
            ...(household ?? { ...CG_DRIVE_DEFAULT_HOUSEHOLD, ...firstTimeHint }),
            ...householdHint,
          })}
          benchmarks={benchmarks}
          isFirstTime={!household}
          onSubmit={(next) => {
            commit({ household: next, items: applyHousehold(list.items, products, next) });
            onStep(1);
          }}
        />
      ) : (
        <>
          <StepProgress sections={sections} index={sectionIndex} onStep={onStep} />

          {hasSuggestions ? (
            <CGNotice>
              We've started your list with what families like yours usually buy. Nothing is final: remove, swap or
              change anything.{" "}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => update((items) => clearSuggested(items))}
              >
                Start with an empty list
              </button>
            </CGNotice>
          ) : null}

          <h2 className="font-display text-3xl tracking-tight">{section.name}</h2>

          {section.subcategories.map((sub) => {
            const suggested = subcategorySuggestedQty(sub, household);
            const average = benchmarks[sub.name];
            return (
              <section key={sub.name} className="space-y-4" aria-label={sub.name} data-testid="cg-drive-subcategory">
                <header className="border-b border-border pb-2">
                  <h3 className="font-display text-xl tracking-tight">{sub.name}</h3>
                  {suggested > 0 || average ? (
                    <p className="mt-0.5 text-sm text-muted-foreground" data-testid="cg-drive-subcategory-line">
                      {suggested > 0 ? `For ${describeHousehold(household)} we suggest ${suggested}` : ""}
                      {suggested > 0 && average ? " · " : ""}
                      {average ? `Families spend about ${usd(average)} a quarter` : ""}
                    </p>
                  ) : null}
                </header>
                {sub.segments.map((segment) => (
                  <CGDriveSegmentBlock
                    key={segment.name}
                    segment={segment}
                    items={list.items}
                    household={household}
                    update={update}
                  />
                ))}
              </section>
            );
          })}

          <footer className="space-y-4 border-t border-border pt-5">
            <div className="flex flex-wrap items-center gap-3">
              {sectionIndex > 0 ? (
                <Button variant="ghost" onClick={() => onStep(sectionIndex)}>
                  Back
                </Button>
              ) : null}
              <Button variant="outline" onClick={goNext}>
                Skip to next section
              </Button>
              <Button style={cgButtonStyle} onClick={goNext}>
                Next
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Don't see what you need? Email{" "}
              <a href="mailto:product@fanpact.net" className="font-semibold underline">
                product@fanpact.net
              </a>
              , or{" "}
              <Link to="/center-grove/shop" className="font-semibold underline">
                shop our everyday store
              </Link>{" "}
              anytime.
            </p>
          </footer>
        </>
      )}

      <BottomBar
        items={list.items}
        products={products}
        userReady={contributionReady}
        contribution={contribution}
        lockedMessage={ordering.canOrder ? null : ordering.message}
      />
    </div>
  );
}
