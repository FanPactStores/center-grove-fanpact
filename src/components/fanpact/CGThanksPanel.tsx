import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useLocation, useRouter } from "@tanstack/react-router";
import { ArrowRight, Heart, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cgMeQuery } from "@/lib/cg-account-queries";
import { useCGSession } from "@/lib/cg-auth";
import { cgChoiceFromDesignation, cgSupportCodeOf } from "@/lib/cg-designation";
import { useCGDrive } from "@/lib/cg-drive-status";
import { cgResolveSupportCode } from "@/lib/cg-students.functions";
import {
  CG_DRIVE_PATH,
  CG_THANKS_ACTION_LABEL,
  cgChildShareName,
  cgThanksDesignee,
  startShoppingLabel,
  startShoppingTarget,
  thanksActions,
  thanksHeadline,
  thanksMeaning,
  type CGThanksEvent,
  type CGThanksPerson,
} from "@/lib/cg-thanks";
import { lastShoppingPage } from "@/lib/cg-thanks-store";
import { cgButtonStyle } from "./CGAccountUI";
import { useCGSettings } from "@/lib/cg-settings";
import { summerLeagueName } from "@/lib/cg-summer";
import { CGChildSharing } from "./CGStudents";

/**
 * The thank-you shown the first time someone chooses who to support (and at the
 * end of registration). One panel only: building a list is one of its buttons.
 */
export function CGThanksPanel({
  event,
  onClose,
  onBuildList,
}: {
  event: Extract<CGThanksEvent, { kind: "panel" }>;
  onClose: () => void;
  /** Opens the everyday shopping-list builder in place of this panel. */
  onBuildList: () => void;
}) {
  const router = useRouter();
  const current = useLocation({ select: (location) => location.href });
  const { session } = useCGSession();
  const signedIn = session !== null;
  const { phase } = useCGDrive();
  const { settings, today } = useCGSettings();
  const me = useQuery({ ...cgMeQuery, enabled: signedIn });
  const [sharing, setSharing] = useState(false);

  // A visitor who came through a family's link: the student's first name comes from the link itself.
  const supportCode = cgSupportCodeOf(event.designation);
  const resolve = useServerFn(cgResolveSupportCode);
  const linked = useQuery({
    queryKey: ["cg", "thanks-student", supportCode],
    enabled: !signedIn && supportCode !== null,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      if (!supportCode) return null;
      const result = await resolve({ data: { code: supportCode } });
      return result.ok && result.student.id === cgChoiceFromDesignation(event.designation)?.targetId ? result.student : null;
    },
  });

  const mine = signedIn && me.data?.userId === session.user.id ? me.data : null;
  const people: CGThanksPerson[] = [
    ...(mine?.children ?? []).map((c) => ({
      id: c.id,
      firstName: c.firstName,
      // During a summer switch the 20% goes to the league.
      shareName: summerLeagueName(c, today, settings) ?? cgChildShareName(c),
      canShare: c.status === "verified" && c.supportCode !== "",
    })),
    ...(mine?.students ?? []).map((s) => ({ id: s.id, firstName: s.firstName, shareName: s.shareName, canShare: false })),
    ...(linked.data
      ? [{ id: linked.data.id, firstName: linked.data.firstName, shareName: `${linked.data.firstName}'s school`, canShare: false }]
      : []),
  ];
  const designee = cgThanksDesignee(event.designation, people);
  const actions = thanksActions({ driveOpen: phase === "open", designee });
  const shareChild =
    designee.kind === "student" && designee.shareChildId
      ? (mine?.children.find((c) => c.id === designee.shareChildId) ?? null)
      : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const startShopping = () => {
    const target = startShoppingTarget({
      current,
      lastShopping: lastShoppingPage(),
      ...(event.returnTo ? { returnTo: event.returnTo } : {}),
    });
    onClose();
    if (!target.stay) router.history.push(target.href);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cg-thanks-title"
      className="fixed inset-0 z-[105] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      data-testid="cg-thanks-panel"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-[var(--surface)] p-6 text-foreground shadow-2xl sm:rounded-2xl sm:p-8"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-md p-2 text-muted-foreground hover:bg-black/5"
        >
          <X className="h-4 w-4" />
        </button>
        <div
          className="flex h-12 w-12 items-center justify-center rounded-full"
          style={{ background: "color-mix(in oklab, var(--community) 14%, white)", color: "var(--community)" }}
          aria-hidden
        >
          <Heart className="h-6 w-6" />
        </div>
        <h2 id="cg-thanks-title" className="mt-4 pr-6 font-display text-2xl leading-tight tracking-tight sm:text-3xl">
          {thanksHeadline(designee)}
        </h2>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base" data-testid="cg-thanks-meaning">
          {thanksMeaning(designee)}
        </p>

        <div className="mt-6 grid gap-2">
          <Button onClick={startShopping} style={cgButtonStyle} className="h-auto min-h-11 whitespace-normal py-2.5 text-left">
            <span className="min-w-0">{startShoppingLabel(designee)}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
          </Button>
          {actions.includes("drive") ? (
            <Button
              variant="outline"
              className="h-auto min-h-11 whitespace-normal py-2.5"
              onClick={() => {
                onClose();
                router.history.push(CG_DRIVE_PATH);
              }}
            >
              {CG_THANKS_ACTION_LABEL.drive}
            </Button>
          ) : null}
          {actions.includes("list") ? (
            <Button
              variant="outline"
              className="h-auto min-h-11 whitespace-normal py-2.5"
              onClick={() => {
                onClose();
                onBuildList();
              }}
            >
              {CG_THANKS_ACTION_LABEL.list}
            </Button>
          ) : null}
          {shareChild && !sharing ? (
            <Button variant="outline" className="h-auto min-h-11 whitespace-normal py-2.5" onClick={() => setSharing(true)}>
              {CG_THANKS_ACTION_LABEL.share}
            </Button>
          ) : null}
        </div>
        {shareChild && sharing ? (
          <div className="mt-4">
            <CGChildSharing child={shareChild} />
          </div>
        ) : null}
        <p className="mt-5 text-xs text-muted-foreground">
          You can change this any time from the green bar at the top of the page.
        </p>
      </div>
    </div>
  );
}
