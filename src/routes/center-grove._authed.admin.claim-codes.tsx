import { Link, createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CGAccountProblem, CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { cgSelectClass } from "@/components/fanpact/CGChildSchoolForm";
import { cgMyAdminScopeQuery } from "@/lib/cg-account-queries";
import {
  CG_BATCH_MAX,
  CG_RECHECK_MESSAGE,
  CG_UNLINK_REASON_MAX,
  claimCardsHtml,
  claimCodeActions,
  claimDisputeActions,
  claimCodesCsv,
  claimFileName,
  claimLink,
  formatClaimCode,
  isClaimCode,
  unlinkReason,
} from "@/lib/cg-claim";
import {
  cgAddSchoolAdmin,
  cgClaimAdminOverview,
  cgClaimBatchCodes,
  cgCreateClaimBatch,
  cgFindClaimCode,
  cgIssueDisputeReplacement,
  cgRemoveSchoolAdmin,
  cgReplaceClaimCode,
  cgUnlinkClaim,
  cgVoidClaimCode,
} from "@/lib/cg-claim.functions";
import type { CGClaimBatchDTO, CGClaimCodeDetail } from "@/lib/cg-claim.server";

const overviewQuery = queryOptions({
  queryKey: ["cg", "claim-admin"],
  queryFn: async () => {
    const result = await cgClaimAdminOverview();
    if (!result.ok) throw new Error("This page is for FanPact and school admins only.");
    return result;
  },
  staleTime: 0,
});

export const Route = createFileRoute("/center-grove/_authed/admin/claim-codes")({
  head: () => ({
    meta: [
      { title: "Family codes — Center Grove × FanPact" },
      { name: "description", content: "Generate, download and manage school-issued family codes." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Page-level check only; the server functions check again themselves.
  beforeLoad: async ({ context }) => {
    const scope = await context.queryClient.fetchQuery(cgMyAdminScopeQuery(context.userId));
    if (!scope.isAdmin && scope.schools.length === 0) throw redirect({ to: "/center-grove/account" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(overviewQuery),
  errorComponent: ClaimCodesError,
  notFoundComponent: ClaimCodesNotFound,
  component: ClaimCodesPage,
});

function ClaimCodesError({ error }: ErrorComponentProps) {
  return <CGAccountProblem message={error instanceof Error && error.message ? error.message : "Please try again."} />;
}

function ClaimCodesNotFound() {
  return <CGAccountProblem message="We couldn't find that page." />;
}

const TRY_AGAIN = "Something went wrong. Please try again.";
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : TRY_AGAIN);

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob(type.startsWith("text/csv") ? ["\ufeff", content] : [content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function ClaimCodesPage() {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(overviewQuery);
  const refresh = () => queryClient.invalidateQueries({ queryKey: overviewQuery.queryKey });
  const schoolName = (slug: string) => data.schools.find((s) => s.slug === slug)?.name ?? slug;

  return (
    <CGPageShell
      width="max-w-3xl"
      eyebrow={data.all ? "FanPact admin" : "School admin"}
      title="Family codes"
      intro="Codes are blank: each one carries only the school, never a student's name. A family uses one code per child."
    >
      <GenerateBatch schools={data.schools} onDone={refresh} />
      <Batches batches={data.batches} schoolName={schoolName} />
      <FindCode schoolName={schoolName} onChanged={refresh} />
      {data.all ? <SchoolAdmins schools={data.schools} admins={data.schoolAdmins} onChanged={refresh} /> : null}
      <Link to="/center-grove/account" className="text-sm font-semibold underline">
        Back to my account
      </Link>
    </CGPageShell>
  );
}

type School = { slug: string; name: string; shortName: string };

function GenerateBatch({ schools, onDone }: { schools: School[]; onDone: () => void }) {
  const create = useServerFn(cgCreateClaimBatch);
  const [schoolSlug, setSchoolSlug] = useState(schools.length === 1 ? (schools[0]?.slug ?? "") : "");
  const [label, setLabel] = useState("");
  const [count, setCount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: { schoolSlug: string; label: string; count: number }) => create({ data: input }),
    onMutate: () => {
      setError(null);
      setDone(null);
    },
    onError: (e) => setError(message(e)),
    onSuccess: (result, input) => {
      if (!result.ok) return setError(result.reason === "school" ? "Choose one of the schools." : "You can't make codes for that school.");
      setDone(`Made ${input.count.toLocaleString()} codes for "${input.label}". Download them below.`);
      setLabel("");
      setCount("");
      onDone();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(count);
    if (!schoolSlug) return setError("Choose a school.");
    if (!label.trim()) return setError('Give the batch a label, for example "CGHS - fall 2027".');
    if (!Number.isInteger(n) || n < 1 || n > CG_BATCH_MAX) return setError(`Enter how many codes to make, from 1 to ${CG_BATCH_MAX.toLocaleString()}.`);
    mutation.mutate({ schoolSlug, label: label.trim(), count: n });
  };

  return (
    <CGCard title="Generate a batch">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? <CGNotice tone="error">{error}</CGNotice> : null}
        {done ? <CGNotice tone="success">{done}</CGNotice> : null}
        <div className="space-y-1.5">
          <Label htmlFor="cg-batch-school">School</Label>
          <select id="cg-batch-school" value={schoolSlug} onChange={(e) => setSchoolSlug(e.target.value)} className={cgSelectClass}>
            <option value="">Choose a school</option>
            {schools.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <div className="space-y-1.5">
            <Label htmlFor="cg-batch-label">Label</Label>
            <Input id="cg-batch-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="CGHS - fall 2027" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cg-batch-count">How many codes</Label>
            <Input id="cg-batch-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} placeholder="1200" />
          </div>
        </div>
        <Button type="submit" disabled={mutation.isPending} style={cgButtonStyle}>
          {mutation.isPending ? "Making codes…" : "Generate batch"}
        </Button>
      </form>
    </CGCard>
  );
}

function Batches({ batches, schoolName }: { batches: CGClaimBatchDTO[]; schoolName: (slug: string) => string }) {
  const loadCodes = useServerFn(cgClaimBatchCodes);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, work: () => Promise<void>) => {
    setError(null);
    setBusy(key);
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  };

  const csv = (batch: CGClaimBatchDTO) =>
    run(`${batch.id}:csv`, async () => {
      const result = await loadCodes({ data: { batchId: batch.id, only: "all" } });
      if (!result.ok) throw new Error("You can't download that batch.");
      downloadFile(claimFileName(result.label, "csv"), claimCodesCsv(result.codes, result.schoolName), "text/csv;charset=utf-8");
    });

  const print = (batch: CGClaimBatchDTO, layout: "cards" | "letters") => {
    // Opened right away, while the click still counts, so the browser doesn't block the new tab.
    const tab = window.open("", "_blank");
    return run(`${batch.id}:${layout}`, async () => {
      try {
        const result = await loadCodes({ data: { batchId: batch.id, only: "unused" } });
        if (!result.ok) throw new Error("You can't print that batch.");
        if (result.codes.length === 0) throw new Error("This batch has no unused codes left to print.");
        const QRCode = await import("qrcode");
        const cards: Array<{ code: string; qrSvg: string }> = [];
        for (const code of result.codes) {
          cards.push({ code, qrSvg: await QRCode.toString(claimLink(code), { type: "svg", margin: 0, errorCorrectionLevel: "M" }) });
        }
        const html = claimCardsHtml({ layout, schoolName: result.schoolName, label: result.label, cards });
        if (tab) tab.location.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
        else downloadFile(claimFileName(`${result.label}-${layout}`, "html"), html, "text/html;charset=utf-8");
      } catch (e) {
        tab?.close();
        throw e;
      }
    });
  };

  return (
    <CGCard title="Batches">
      {error ? (
        <div className="mb-4">
          <CGNotice tone="error">{error}</CGNotice>
        </div>
      ) : null}
      {batches.length === 0 ? (
        <p className="text-sm text-muted-foreground">No batches yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {batches.map((batch) => (
            <li key={batch.id} className="space-y-3 py-4 first:pt-0 last:pb-0" data-testid="cg-claim-batch">
              <div className="min-w-0">
                <div className="truncate text-base font-semibold">{batch.label}</div>
                <div className="truncate text-sm text-muted-foreground">
                  {schoolName(batch.schoolSlug)} ·{" "}
                  {new Date(batch.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-sm" data-testid="cg-claim-counts">
                {(["unused", "claimed", "void"] as const).map((status) => (
                  <div key={status} className="rounded-md border border-border p-2">
                    <dt className="text-xs uppercase tracking-wider text-muted-foreground">{status}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{batch.counts[status].toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void csv(batch)}>
                  {busy === `${batch.id}:csv` ? "Preparing…" : "Download CSV"}
                </Button>
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void print(batch, "cards")}>
                  {busy === `${batch.id}:cards` ? "Preparing…" : "Print cards"}
                </Button>
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void print(batch, "letters")}>
                  {busy === `${batch.id}:letters` ? "Preparing…" : "Print letters"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        The CSV lists every code that isn't void, with an empty "school use" column for the school's own student
        reference. Cards and letters print the unused codes only, each with its QR code.
      </p>
    </CGCard>
  );
}

const STATUS_LABEL = { unused: "Unused", claimed: "Claimed", void: "Void" } as const;

function FindCode({ schoolName, onChanged }: { schoolName: (slug: string) => string; onChanged: () => void }) {
  const find = useServerFn(cgFindClaimCode);
  const voidCode = useServerFn(cgVoidClaimCode);
  const replace = useServerFn(cgReplaceClaimCode);
  const [code, setCode] = useState("");
  const [found, setFound] = useState<CGClaimCodeDetail | null>(null);
  const [note, setNote] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);

  const search = useMutation({
    // `keepNote`: a refresh after voiding or replacing, which must not hide what just happened.
    mutationFn: (input: { code: string; keepNote?: boolean }) => find({ data: { code: input.code } }),
    onMutate: (input) => {
      if (!input.keepNote) setNote(null);
      setFound(null);
    },
    onError: (e) => setNote({ tone: "error", text: message(e) }),
    onSuccess: (result, input) => {
      if (result.ok && result.found) setFound(result.found);
      else if (!input.keepNote) setNote({ tone: "info", text: "No code like that in the schools you manage." });
    },
  });
  const act = useMutation({
    mutationFn: (input: { action: "void" | "replace"; code: string }) =>
      input.action === "void" ? voidCode({ data: { code: input.code } }) : replace({ data: { code: input.code } }),
    onMutate: () => setNote(null),
    onError: (e) => setNote({ tone: "error", text: message(e) }),
    onSuccess: (result, input) => {
      if (!result.ok) {
        setNote({ tone: "error", text: "That code is no longer unused, so it can't be changed." });
      } else if ("code" in result && typeof result.code === "string") {
        setNote({
          tone: "success",
          text: `Replacement code: ${formatClaimCode(result.code)}. ${formatClaimCode(input.code)} no longer works.`,
        });
      } else {
        setNote({ tone: "success", text: `${formatClaimCode(input.code)} is void and no longer works.` });
      }
      onChanged();
      search.mutate({ code: input.code, keepNote: true });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!isClaimCode(code)) return setNote({ tone: "error", text: "A family code has 8 letters and numbers, like ABCD-2345." });
    search.mutate({ code });
  };
  const actions = found ? claimCodeActions(found.status) : null;
  const day = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";

  return (
    <CGCard title="Look up a code">
      <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="cg-code-search" className="sr-only">
            Family code
          </Label>
          <Input
            id="cg-code-search"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={20}
            autoComplete="off"
            placeholder="XXXX-XXXX"
            className="font-mono uppercase tracking-widest"
          />
        </div>
        <Button type="submit" variant="outline" disabled={search.isPending}>
          {search.isPending ? "Searching…" : "Search"}
        </Button>
      </form>
      {found ? (
        <div className="mt-4 space-y-3 rounded-md border border-border p-3 text-sm" data-testid="cg-code-detail">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <span className="font-mono text-base font-semibold tracking-widest">{formatClaimCode(found.code)}</span>
            <span className="rounded-full border border-border px-2 py-0.5 text-xs font-semibold uppercase tracking-wider" data-testid="cg-code-status">
              {STATUS_LABEL[found.status]}
            </span>
          </div>
          <p className="text-muted-foreground">
            {schoolName(found.schoolSlug)} · {found.batchLabel}
            {found.status === "claimed" && found.claimedAt ? ` · claimed ${day(found.claimedAt)}` : ""}
            {found.status === "void" && found.voidedAt
              ? ` · ${found.unlinked ? "unlinked" : "void since"} ${day(found.voidedAt)}`
              : ""}
            {found.replacedBy ? ` · replaced by ${formatClaimCode(found.replacedBy)}` : ""}
          </p>
          {actions?.canVoid ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={act.isPending}
                onClick={() => {
                  if (window.confirm(`Void ${formatClaimCode(found.code)}? It will stop working and can't be brought back.`)) {
                    act.mutate({ action: "void", code: found.code });
                  }
                }}
              >
                Void this code
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={act.isPending}
                onClick={() => {
                  if (window.confirm(`Issue a replacement for ${formatClaimCode(found.code)}? The old code will stop working.`)) {
                    act.mutate({ action: "replace", code: found.code });
                  }
                }}
              >
                Issue a replacement
              </Button>
            </div>
          ) : null}
          {found.status === "void" ? <p className="text-xs text-muted-foreground">A void code can't be used again.</p> : null}
          <CodeDispute
            found={found}
            onDone={(text) => {
              setNote({ tone: "success", text });
              onChanged();
              search.mutate({ code: found.code, keepNote: true });
            }}
          />
          {found.log.length > 0 ? (
            <div className="space-y-1 border-t border-border pt-3" data-testid="cg-code-log">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">History</div>
              <ul className="space-y-1 text-xs">
                {found.log.map((entry) => (
                  <li key={`${entry.at}-${entry.action}`} className="break-words">
                    {day(entry.at)} ·{" "}
                    {entry.action === "unlink"
                      ? "Claim unlinked"
                      : `Replacement issued${entry.replacementCode ? `: ${formatClaimCode(entry.replacementCode)}` : ""}`}{" "}
                    by {entry.by} ({entry.role === "fanpact_admin" ? "FanPact admin" : "school admin"})
                    {entry.reason ? `. Reason: ${entry.reason}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {note ? (
        <div className="mt-4">
          <CGNotice tone={note.tone}>{note.text}</CGNotice>
        </div>
      ) : null}
    </CGCard>
  );
}

const UNLINK_PROBLEM = {
  forbidden: "You can't change codes for that school.",
  reason: "Enter a reason for unlinking this claim.",
  not_claimed: "That code is no longer claimed, so there is nothing to unlink.",
} as const;

/** The dispute fix for one code: unlink a claimed code (with a reason), then a replacement for the rightful family. */
function CodeDispute({ found, onDone }: { found: CGClaimCodeDetail; onDone: (text: string) => void }) {
  const unlink = useServerFn(cgUnlinkClaim);
  const replace = useServerFn(cgIssueDisputeReplacement);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const actions = claimDisputeActions(found);
  const who = found.student ? `${found.student.firstName} ${found.student.lastName}` : "The student";

  const unlinkMutation = useMutation({
    mutationFn: (input: { code: string; reason: string }) => unlink({ data: input }),
    onMutate: () => setError(null),
    onError: (e) => setError(message(e)),
    onSuccess: (result) => {
      if (!result.ok) return setError(UNLINK_PROBLEM[result.reason]);
      onDone(
        `${formatClaimCode(found.code)} is unlinked. ${who} is now pending and earns nothing new until an admin approves or rejects the link under Pending children. You can now issue a replacement code for the rightful family.`,
      );
    },
  });
  const replaceMutation = useMutation({
    mutationFn: (code: string) => replace({ data: { code } }),
    onMutate: () => setError(null),
    onError: (e) => setError(message(e)),
    onSuccess: (result) => {
      if (!result.ok) {
        return setError(
          result.reason === "forbidden"
            ? UNLINK_PROBLEM.forbidden
            : "A replacement code was already issued for this claim.",
        );
      }
      onDone(`Replacement code for the rightful family: ${formatClaimCode(result.code)}.`);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const why = unlinkReason(reason);
    if (!why) return setError(UNLINK_PROBLEM.reason);
    unlinkMutation.mutate({ code: found.code, reason: why });
  };

  if (!actions.canUnlink && !found.unlinked) return null;
  return (
    <div className="space-y-3" data-testid="cg-code-dispute">
      {found.student ? (
        <p className="break-words">
          {found.unlinked ? "Was linked to " : "Linked to "}
          <span className="font-semibold">
            {found.student.firstName} {found.student.lastName}
          </span>{" "}
          by {found.student.guardianEmail || "unknown email"}
        </p>
      ) : null}
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      {actions.canUnlink && !open ? (
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          Unlink this claim
        </Button>
      ) : null}
      {actions.canUnlink && open ? (
        <form onSubmit={submit} className="space-y-3 rounded-md border border-border p-3" noValidate>
          <p className="text-xs text-muted-foreground">
            The code stops working. {who} moves to pending and stops earning until an admin approves or rejects the
            link under Pending children. The guardian will see: "{CG_RECHECK_MESSAGE}" Contributions already held for
            the student are not changed.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="cg-unlink-reason">Reason (required)</Label>
            <Textarea
              id="cg-unlink-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={CG_UNLINK_REASON_MAX}
              rows={3}
              placeholder="For example: the school confirmed this code was sent home with a different student."
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={unlinkMutation.isPending} style={cgButtonStyle}>
              {unlinkMutation.isPending ? "Unlinking…" : "Unlink this claim"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={unlinkMutation.isPending}
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {actions.canIssueReplacement ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Give the rightful family a new code for the same school. It can be issued once.
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={replaceMutation.isPending}
            onClick={() => replaceMutation.mutate(found.code)}
          >
            {replaceMutation.isPending ? "Issuing…" : "Issue a replacement code"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function SchoolAdmins({
  schools,
  admins,
  onChanged,
}: {
  schools: School[];
  admins: Array<{ id: string; schoolSlug: string; email: string }>;
  onChanged: () => void;
}) {
  const add = useServerFn(cgAddSchoolAdmin);
  const remove = useServerFn(cgRemoveSchoolAdmin);
  const [schoolSlug, setSchoolSlug] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  const addMutation = useMutation({
    mutationFn: (input: { schoolSlug: string; email: string }) => add({ data: input }),
    onMutate: () => setError(null),
    onError: () => setError("Enter a full email address."),
    onSuccess: (result) => {
      if (!result.ok) return setError("We couldn't add that school admin.");
      setEmail("");
      onChanged();
    },
  });
  const removeMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onMutate: () => setError(null),
    onError: (e) => setError(message(e)),
    onSuccess: () => onChanged(),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!schoolSlug) return setError("Choose a school.");
    if (!email.trim()) return setError("Enter the school admin's email.");
    addMutation.mutate({ schoolSlug, email: email.trim() });
  };

  return (
    <CGCard title="School admins">
      <p className="mb-4 text-sm text-muted-foreground">
        A school admin signs in with this email and manages only that school's codes and pending children.
      </p>
      {error ? (
        <div className="mb-4">
          <CGNotice tone="error">{error}</CGNotice>
        </div>
      ) : null}
      {admins.length > 0 ? (
        <ul className="mb-4 divide-y divide-border rounded-md border border-border text-sm" data-testid="cg-school-admins">
          {admins.map((a) => (
            <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-2">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{a.email}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {schools.find((s) => s.slug === a.schoolSlug)?.name ?? a.schoolSlug}
                </span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0"
                disabled={removeMutation.isPending}
                onClick={() => removeMutation.mutate(a.id)}
                aria-label={`Remove ${a.email}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="cg-admin-school">School</Label>
          <select id="cg-admin-school" value={schoolSlug} onChange={(e) => setSchoolSlug(e.target.value)} className={cgSelectClass}>
            <option value="">Choose a school</option>
            {schools.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cg-admin-email">School admin's email</Label>
          <Input id="cg-admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="off" />
        </div>
        <Button type="submit" variant="outline" disabled={addMutation.isPending}>
          {addMutation.isPending ? "Adding…" : "Add"}
        </Button>
      </form>
    </CGCard>
  );
}
