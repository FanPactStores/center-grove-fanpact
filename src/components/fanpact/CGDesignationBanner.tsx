import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { CG_SIGNED_OUT_BAR_LABEL } from "@/lib/cg-checkout";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cgMeQuery, mePeople } from "@/lib/cg-account-queries";
import type { CGDesignationDTO } from "@/lib/cg-account-shared";
import { useCGSession } from "@/lib/cg-auth";
import {
  CG_GENERAL_DESIGNATION,
  cgChoiceFromDesignation,
  cgClearsOnSignOut,
  cgDesignationFromChoice,
  cgSupportCodeOf,
  isCGChildDesignation,
  isCGLeagueDesignation,
  reconcileCGDesignation,
} from "@/lib/cg-designation";
import { useCGDesignation, useSaveCGAccountChoice } from "@/lib/cg-designation-hooks";
import { useCGSettings } from "@/lib/cg-settings";
import { CG_LEAGUES_OFF_BROWSER_NOTICE } from "@/lib/cg-summer";
import { CG_THANKS_FLASH_MS } from "@/lib/cg-thanks";
import { announceCGThanks, clearCGThanks, rememberShoppingPage, useCGThanksPending } from "@/lib/cg-thanks-store";
import { clearDesignation, setDesignation, useDesignation, type Designation } from "@/lib/designation";
import { cgButtonStyle } from "./CGAccountUI";
import { CGDesignationModal } from "./CGDesignationModal";
import { StarterModal } from "./StarterModal";
import { CGInfoNotice, CGThanksNotice } from "./CGThanksNotice";
import { CGThanksPanel } from "./CGThanksPanel";

/** Which login this browser's designation was last settled with. */
const SYNCED_KEY = "cg-designation-synced-user";
const readSynced = () => {
  try {
    return window.localStorage.getItem(SYNCED_KEY);
  } catch {
    return null;
  }
};
const writeSynced = (userId: string | null) => {
  try {
    if (userId) window.localStorage.setItem(SYNCED_KEY, userId);
    else window.localStorage.removeItem(SYNCED_KEY);
  } catch {
    // Storage unavailable: the question may simply be asked again.
  }
};

type Ask = { browser: Designation; browserChoice: CGDesignationDTO; supportCode: string | null; account: Designation };

/**
 * Keeps the browser's everyday designation and the account's saved one the
 * same while a family is signed in; the rules are reconcileCGDesignation.
 */
function useCGDesignationSync() {
  const { ready, session } = useCGSession();
  const userId = session?.user.id ?? null;
  const queryClient = useQueryClient();
  const meQuery = useQuery({ ...cgMeQuery, enabled: userId !== null });
  const { designation, isCustom } = useDesignation("center-grove");
  const saveAccount = useSaveCGAccountChoice();
  const { leaguesOff } = useCGSettings();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const me = meQuery.data;
  const fetching = meQuery.isFetching;
  const { code, name, subtitle, kind } = designation;

  useEffect(() => {
    if (!ready) return;
    const current: Designation = { kind, name, code, ...(subtitle ? { subtitle } : {}) };
    // Summer leagues are off: a league choice left in this browser becomes the foundation.
    // A signed-out visitor is told; a signed-in family has the notice on its dashboard.
    if (leaguesOff && isCustom && isCGLeagueDesignation(current)) {
      clearDesignation("center-grove");
      if (!userId) announceCGThanks({ kind: "info", text: CG_LEAGUES_OFF_BROWSER_NOTICE });
      return;
    }
    if (!userId) {
      writeSynced(null);
      setAsk(null);
      // A child's name never stays behind in a signed-out browser (a family's own link is the one exception).
      if (cgClearsOnSignOut(current)) clearDesignation("center-grove");
      return;
    }
    if (!me || me.userId !== userId || fetching || saving.current) return;

    const raw = isCustom ? cgChoiceFromDesignation(current) : null;
    // An own-child choice only counts when the child belongs to this family; a student choice is checked by the server.
    const browserChoice =
      raw?.type === "child" && isCGChildDesignation(current) && !me.children.some((c) => c.id === raw.targetId) ? null : raw;
    const supportCode = cgSupportCodeOf(current);
    const saved = cgDesignationFromChoice(me.designation, mePeople(me));
    // An account choice still on a league while leagues are off also reads as the foundation.
    const account = leaguesOff && isCGLeagueDesignation(saved) ? CG_GENERAL_DESIGNATION : saved;
    const decision = reconcileCGDesignation({
      browser: browserChoice,
      account: me.designation,
      synced: readSynced() === userId,
    });

    if (decision === "ask" && browserChoice) {
      setAsk((prev) =>
        prev && prev.browser.code === current.code && prev.account.code === account.code
          ? prev
          : { browser: current, browserChoice, supportCode, account },
      );
      return;
    }
    setAsk(null);

    if (decision === "browser" && browserChoice) {
      saving.current = true;
      (supportCode ? saveAccount(browserChoice, supportCode) : saveAccount(browserChoice))
        .then((result) => {
          writeSynced(userId);
          // Not a choice the account accepts: fall back to what the account holds.
          if (!result.ok) void queryClient.invalidateQueries({ queryKey: cgMeQuery.queryKey });
        })
        .catch(() => undefined)
        .finally(() => {
          saving.current = false;
        });
      return;
    }

    writeSynced(userId);
    if (account.kind === "general") {
      if (isCustom) setDesignation("center-grove", CG_GENERAL_DESIGNATION);
    } else if (account.code !== code || account.name !== name || account.subtitle !== subtitle) {
      setDesignation("center-grove", account);
    }
  }, [ready, userId, me, fetching, isCustom, code, name, subtitle, kind, saveAccount, queryClient, leaguesOff]);

  const useBrowser = async () => {
    if (!ask || !userId) return;
    setBusy(true);
    try {
      const result = ask.supportCode
        ? await saveAccount(ask.browserChoice, ask.supportCode)
        : await saveAccount(ask.browserChoice);
      writeSynced(userId);
      if (!result.ok) setDesignation("center-grove", ask.account);
      else announceCGThanks({ kind: "notice", designation: ask.browser, previous: ask.account });
      setAsk(null);
    } catch {
      // Left open so the family can try again.
    } finally {
      setBusy(false);
    }
  };
  const keepAccount = () => {
    if (!ask || !userId) return;
    writeSynced(userId);
    setDesignation("center-grove", ask.account);
    announceCGThanks({ kind: "notice", designation: ask.account, previous: ask.browser });
    setAsk(null);
  };

  return { ask, busy, useBrowser, keepAccount };
}

/** Center Grove's green bar: one designation for everyday shopping and the Pantry Drive. */
export function CGDesignationBanner() {
  const { designation, isCustom, set } = useCGDesignation();
  const { ready: sessionReady, session } = useCGSession();
  // Signed out, nothing is applied to an order: the bar invites to sign in and shows the pick this browser holds.
  const signedOut = sessionReady && session === null;
  const { ask, busy, useBrowser, keepAccount } = useCGDesignationSync();
  const [open, setOpen] = useState(false);
  const [starterOpen, setStarterOpen] = useState(false);
  const pending = useCGThanksPending();
  const [flash, setFlash] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlight = () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setFlash(true);
    flashTimer.current = setTimeout(() => setFlash(false), CG_THANKS_FLASH_MS);
  };
  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  // "Start shopping" returns to the last product, shop, cart or checklist page of this tab.
  const href = useLocation({ select: (location) => location.href });
  useEffect(() => rememberShoppingPage(href), [href]);

  // A later change: a small notice, and the bar lights up to show where the choice lives.
  const noticeId = pending?.kind === "notice" || pending?.kind === "info" ? pending.id : null;
  useEffect(() => {
    if (noticeId !== null) highlight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noticeId]);
  const closeNotice = useCallback(() => {
    if (noticeId !== null) clearCGThanks(noticeId);
  }, [noticeId]);

  return (
    <>
      <div
        className="border-b text-xs transition-[background-color,box-shadow] duration-500"
        style={{
          background: `color-mix(in oklab, var(--community) ${flash ? 34 : 12}%, white)`,
          borderColor: "color-mix(in oklab, var(--community) 30%, white)",
          boxShadow: flash ? "inset 0 0 0 2px var(--community)" : "inset 0 0 0 0 transparent",
          color: "var(--ink)",
        }}
        data-testid="cg-designation-bar"
        data-highlight={flash ? "on" : "off"}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <Target className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--community)" }} />
            {signedOut ? (
              <span className="truncate" data-testid="cg-designation-bar-signed-out">
                <Link to="/center-grove/sign-in" className="font-semibold underline" style={{ color: "var(--community)" }}>
                  {CG_SIGNED_OUT_BAR_LABEL}
                </Link>
                {isCustom ? (
                  <span className="ml-1 text-muted-foreground">
                    · Your pick:{" "}
                    <span className="font-semibold" data-testid="cg-designation-bar-name">
                      {designation.name}
                    </span>
                  </span>
                ) : null}
              </span>
            ) : (
              <span className="truncate">
                <span className="text-muted-foreground">Contributing to:</span>{" "}
                <span className="font-semibold" style={{ color: "var(--community)" }} data-testid="cg-designation-bar-name">
                  {designation.name}
                </span>
                {designation.subtitle && <span className="ml-1 text-muted-foreground">· {designation.subtitle}</span>}
              </span>
            )}
          </div>
          <button
            onClick={() => setOpen(true)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors hover:bg-black/5"
            style={{ color: "var(--community)" }}
            aria-label="Change designation"
          >
            <Pencil className="h-3 w-3" />
            {isCustom ? "Change" : "Designate"}
          </button>
        </div>
      </div>
      <CGDesignationModal
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={(d) => {
          setOpen(false);
          // The thank-you panel or the small notice follows; no second pop-up.
          void set(d);
        }}
        title="Choose your Center Grove designation"
      />
      {pending?.kind === "panel" && !ask ? (
        <CGThanksPanel
          event={pending}
          onClose={() => {
            clearCGThanks(pending.id);
            highlight();
          }}
          onBuildList={() => setStarterOpen(true)}
        />
      ) : null}
      {pending?.kind === "notice" && !ask ? (
        <CGThanksNotice
          key={pending.id}
          designation={pending.designation}
          onClose={closeNotice}
          onUndo={() => {
            const { previous } = pending;
            closeNotice();
            void set(previous, { quiet: true }).then((restored) => {
              if (restored) highlight();
            });
          }}
        />
      ) : null}
      {pending?.kind === "info" && !ask ? <CGInfoNotice key={pending.id} text={pending.text} onClose={closeNotice} /> : null}
      <StarterModal open={starterOpen} storeId="center-grove" onClose={() => setStarterOpen(false)} />
      {ask ? (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="cg-designation-ask-title"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-[var(--surface)] p-6 text-foreground shadow-2xl">
            <h2 id="cg-designation-ask-title" className="font-display text-2xl tracking-tight">
              Use {ask.browser.name} or keep {ask.account.name}?
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              You picked {ask.browser.name} on this device before signing in. Your account is set to {ask.account.name}.
              Your choice applies to everyday shopping and the Pantry Drive.
            </p>
            <div className="mt-5 grid gap-2">
              <Button onClick={() => void useBrowser()} disabled={busy} style={cgButtonStyle} className="h-auto whitespace-normal py-2.5">
                {busy ? "Saving…" : `Use ${ask.browser.name}`}
              </Button>
              <Button variant="outline" onClick={keepAccount} disabled={busy} className="h-auto whitespace-normal py-2.5">
                Keep {ask.account.name}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
