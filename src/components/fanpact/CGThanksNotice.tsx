import { useEffect, useState } from "react";
import { useLocation, useRouter } from "@tanstack/react-router";
import { ArrowRight, Heart, X } from "lucide-react";
import { useCGDesignation } from "@/lib/cg-designation-hooks";
import {
  CG_THANKS_NOTICE_MS,
  START_SHOPPING_LABEL,
  changeNoticeText,
  startShoppingTarget,
  supportingBarText,
  supportingOnPage,
} from "@/lib/cg-thanks";
import { lastShoppingPage } from "@/lib/cg-thanks-store";
import type { Designation } from "@/lib/designation";

/** "Start shopping": stay on a shopping page, else the last one of this tab, else the shop. */
function useStartShopping() {
  const router = useRouter();
  const current = useLocation({ select: (location) => location.href });
  return () => {
    const target = startShoppingTarget({ current, lastShopping: lastShoppingPage() });
    if (!target.stay) router.history.push(target.href);
  };
}

const shopButtonClass =
  "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-sm font-semibold whitespace-nowrap";
const shopButtonStyle = { background: "var(--community)", color: "white" };

/**
 * The small notice after a later change: "Now supporting ... - Start shopping -> - Undo".
 * It leaves by itself after about 10 seconds, unless the mouse or keyboard focus
 * reached it: then it stays until dismissed.
 */
export function CGThanksNotice({
  designation,
  onClose,
  onUndo,
}: {
  designation: Designation;
  onClose: () => void;
  onUndo: () => void;
}) {
  const [held, setHeld] = useState(false);
  const startShopping = useStartShopping();
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(onClose, CG_THANKS_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [held, onClose]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex justify-center px-3">
      <div
        role="status"
        aria-live="polite"
        data-testid="cg-thanks-notice"
        data-held={held ? "yes" : "no"}
        onMouseEnter={() => setHeld(true)}
        onFocus={() => setHeld(true)}
        className="pointer-events-auto flex w-full max-w-xl flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-[var(--surface)] py-2.5 pl-4 pr-2 text-sm text-foreground shadow-2xl"
      >
        <span className="min-w-0 flex-1 basis-48 font-medium">{changeNoticeText(designation)}</span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className={shopButtonClass}
            style={shopButtonStyle}
            onClick={() => {
              onClose();
              startShopping();
            }}
          >
            {START_SHOPPING_LABEL}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            className="min-h-10 rounded-md px-3 py-2 text-sm font-semibold underline underline-offset-2 hover:bg-black/5"
            onClick={onUndo}
          >
            Undo
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            className="rounded-md p-2 text-muted-foreground hover:bg-black/5"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

/** A small plain notice in the same place: a message and Dismiss. Leaves after about 10 seconds unless hovered or focused. */
export function CGInfoNotice({ text, onClose }: { text: string; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(onClose, CG_THANKS_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [held, onClose]);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex justify-center px-3">
      <div
        role="status"
        aria-live="polite"
        data-testid="cg-info-notice"
        onMouseEnter={() => setHeld(true)}
        onFocus={() => setHeld(true)}
        className="pointer-events-auto grid w-full max-w-xl grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-xl border border-border bg-[var(--surface)] py-2.5 pl-4 pr-2 text-sm text-foreground shadow-2xl"
      >
        <span className="min-w-0 py-1.5 font-medium">{text}</span>
        <button type="button" aria-label="Dismiss" className="rounded-md p-2 text-muted-foreground hover:bg-black/5" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * On a school, activity or league page: once the visitor supports someone shown
 * on that page, the way back to shopping stays at the bottom of the screen.
 */
export function CGSupportingBar({ designations }: { designations: Designation[] }) {
  const { designation, isCustom } = useCGDesignation();
  const startShopping = useStartShopping();
  if (!supportingOnPage({ current: designation, chosen: isCustom, page: designations })) return null;
  return (
    <>
      {/* Keeps the end of the page clear of the bar. */}
      <div className="h-16" aria-hidden />
      <div
        role="region"
        aria-label="Your designation"
        data-testid="cg-supporting-bar"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Heart className="h-4 w-4 shrink-0" style={{ color: "var(--community)" }} aria-hidden />
            <span className="truncate font-medium">{supportingBarText(designation)}</span>
          </div>
          <button type="button" className={shopButtonClass} style={shopButtonStyle} onClick={startShopping}>
            {START_SHOPPING_LABEL}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </>
  );
}
