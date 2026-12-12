import { useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, MessageSquare, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cgMeQuery } from "@/lib/cg-account-queries";
import { tidyName, type CGChildDTO } from "@/lib/cg-account-shared";
import { useCGSession } from "@/lib/cg-auth";
import { cgChoiceFromDesignation, cgStudentDesignation } from "@/lib/cg-designation";
import { useCGDesignation } from "@/lib/cg-designation-hooks";
import type { Designation } from "@/lib/designation";
import { usd } from "@/lib/format";
import { consentText, isSupportCode, supportLink, supportSmsHref, type CGStudentResult } from "@/lib/cg-students";
import {
  cgChildSupporters,
  cgFindStudent,
  cgRegenerateSupportCode,
  cgRemoveStudent,
  cgResolveSupportCode,
  cgSetChildConsent,
  cgSetStudentShowName,
} from "@/lib/cg-students.functions";
import { CGNotice } from "./CGAccountUI";
import { cgSelectClass } from "./CGChildSchoolForm";

const TRY_AGAIN = "Something went wrong. Please try again.";
const LIMITED = "That's a lot of tries in a short time. Please wait a few minutes and try again.";
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : TRY_AGAIN);
const onEnter = (run: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") {
    e.preventDefault();
    run();
  }
};

/**
 * "My students" for family and friends: the saved students as a quick switch,
 * "Find a student" (signed-in accounts, exact full name) and "I have a family
 * code". Only ever shows "Alex T." and what the guardian allows. Not a <form>,
 * so it can sit inside one.
 */
export function CGStudentPicker({ onPick }: { onPick: (designation: Designation) => void }) {
  const { session } = useCGSession();
  const signedIn = session !== null;
  const queryClient = useQueryClient();
  const meQuery = useQuery({ ...cgMeQuery, enabled: signedIn });
  const students = signedIn ? (meQuery.data?.students ?? []) : [];
  const { designation } = useCGDesignation();
  const currentChoice = cgChoiceFromDesignation(designation);
  const currentId = currentChoice?.type === "child" ? currentChoice.targetId : null;
  const current = students.find((s) => s.id === currentId) ?? null;

  const find = useServerFn(cgFindStudent);
  const resolve = useServerFn(cgResolveSupportCode);
  const remove = useServerFn(cgRemoveStudent);
  const setShowName = useServerFn(cgSetStudentShowName);

  const [finding, setFinding] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [results, setResults] = useState<CGStudentResult[] | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: cgMeQuery.queryKey });

  const search = useMutation({
    mutationFn: (input: { firstName: string; lastName: string }) => find({ data: input }),
    onMutate: () => {
      setError(null);
      setResults(null);
    },
    onError: (e) => setError(message(e)),
    onSuccess: (result) => (result.ok ? setResults(result.results) : setError(LIMITED)),
  });
  const runSearch = () => {
    const input = { firstName: tidyName(firstName), lastName: tidyName(lastName) };
    if (!input.firstName || !input.lastName) return setError("Enter the student's full first and last name.");
    search.mutate(input);
  };

  const useCode = useMutation({
    mutationFn: (value: string) => resolve({ data: { code: value } }),
    onMutate: () => setError(null),
    onError: (e) => setError(message(e)),
    onSuccess: (result) => {
      if (!result.ok) {
        setError(result.reason === "limited" ? LIMITED : "We couldn't find that family code. Check it with the family and try again.");
        return;
      }
      setCode("");
      onPick(cgStudentDesignation(result.student, result.code));
    },
  });
  const runCode = () => {
    if (!isSupportCode(code)) return setError("Enter the family code exactly as you received it.");
    useCode.mutate(code);
  };

  const removeStudent = useMutation({
    mutationFn: (childId: string) => remove({ data: { childId } }),
    onMutate: () => setError(null),
    onError: (e) => setError(message(e)),
    onSuccess: () => void refresh(),
  });
  const showName = useMutation({
    mutationFn: (input: { childId: string; show: boolean }) => setShowName({ data: input }),
    onMutate: () => setError(null),
    onError: (e) => setError(message(e)),
    onSuccess: () => void refresh(),
  });

  return (
    <div className="space-y-4" data-testid="cg-student-picker">
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}

      {students.length > 0 ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="cg-my-students">Supporting:</Label>
            <select
              id="cg-my-students"
              value={current?.id ?? ""}
              onChange={(e) => {
                const student = students.find((s) => s.id === e.target.value);
                if (student) onPick(cgStudentDesignation(student));
              }}
              className={cgSelectClass}
            >
              <option value="" disabled>
                Choose one of your students
              </option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              One student at a time. Each order supports the student selected at checkout.
            </p>
          </div>
          <ul className="divide-y divide-border rounded-md border border-border">
            {students.map((s) => (
              <li key={s.id} className="space-y-2 p-3 text-sm" data-testid="cg-my-student">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <span className="min-w-0 font-semibold">{s.line}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                    disabled={removeStudent.isPending}
                    onClick={() => removeStudent.mutate(s.id)}
                    aria-label={`Remove ${s.label}`}
                  >
                    Remove
                  </Button>
                </div>
                <label className="flex min-h-9 cursor-pointer items-start gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={s.showName}
                    disabled={showName.isPending}
                    onChange={(e) => showName.mutate({ childId: s.id, show: e.target.checked })}
                  />
                  Let {s.firstName}'s family see my name
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {signedIn ? (
        finding ? (
          <div className="space-y-3 rounded-md border border-border p-3">
            <p className="text-sm font-semibold">Find a student</p>
            <p className="text-xs text-muted-foreground">
              Type the student's full first and last name. Only students whose family turned this on can be found.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cg-find-first">Student's first name</Label>
                <Input
                  id="cg-find-first"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  onKeyDown={onEnter(runSearch)}
                  maxLength={60}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cg-find-last">Student's last name</Label>
                <Input
                  id="cg-find-last"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  onKeyDown={onEnter(runSearch)}
                  maxLength={60}
                  autoComplete="off"
                />
              </div>
            </div>
            <Button type="button" variant="outline" disabled={search.isPending} onClick={runSearch}>
              {search.isPending ? "Searching…" : "Search"}
            </Button>
            {results && results.length === 0 ? (
              <CGNotice>
                We couldn't find a student with that exact name. Check the full first and last name, or ask the family
                for their code.
              </CGNotice>
            ) : null}
            {results && results.length > 0 ? (
              <ul className="space-y-2" data-testid="cg-find-results">
                {results.map((r) => (
                  <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border p-3 text-sm">
                    <span className="min-w-0 font-semibold">{r.line}</span>
                    <Button
                      type="button"
                      size="sm"
                      className="shrink-0"
                      onClick={() => {
                        setResults(null);
                        setFirstName("");
                        setLastName("");
                        setFinding(false);
                        onPick(cgStudentDesignation(r));
                      }}
                    >
                      Support {r.firstName}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <Button type="button" variant="outline" onClick={() => setFinding(true)}>
            {students.length > 0 ? "+ Find another student" : "Find a student"}
          </Button>
        )
      ) : (
        <p className="text-sm text-muted-foreground">
          To find a student by name,{" "}
          <Link to="/center-grove/sign-in" className="font-semibold text-foreground underline">
            sign in
          </Link>{" "}
          or{" "}
          <Link to="/center-grove/register" className="font-semibold text-foreground underline">
            create an account
          </Link>
          . A family code works without one.
        </p>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="cg-family-code">I have a family code</Label>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Input
            id="cg-family-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={onEnter(runCode)}
            maxLength={20}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="For example AX7K2P"
          />
          <Button type="button" variant="outline" disabled={useCode.isPending} onClick={runCode}>
            {useCode.isPending ? "Checking…" : "Use code"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The guardian's consent checkbox; off until the guardian ticks it. */
export function CGChildConsent({ child }: { child: CGChildDTO }) {
  const queryClient = useQueryClient();
  const save = useServerFn(cgSetChildConsent);
  const [consent, setConsent] = useState(child.searchConsent);
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (next: boolean) => save({ data: { childId: child.id, consent: next } }),
    onMutate: (next) => {
      setError(null);
      setConsent(next);
    },
    onError: (e, next) => {
      setConsent(!next);
      setError(message(e));
    },
    onSuccess: (result, next) => {
      if (!result.ok) {
        setConsent(!next);
        setError(TRY_AGAIN);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: cgMeQuery.queryKey });
    },
  });
  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-start gap-2 text-sm" data-testid="cg-child-consent">
        <input
          type="checkbox"
          className="mt-1"
          checked={consent}
          disabled={mutation.isPending}
          onChange={(e) => mutation.mutate(e.target.checked)}
        />
        <span>{consentText(child.firstName)}</span>
      </label>
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
    </div>
  );
}

/** A verified child's sharing tools on the guardian dashboard: consent, the personal link and supporters. */
export function CGChildSharing({ child }: { child: CGChildDTO }) {
  const queryClient = useQueryClient();
  const regenerate = useServerFn(cgRegenerateSupportCode);
  const loadSupporters = useServerFn(cgChildSupporters);
  const supporters = useQuery({ queryKey: ["cg", "supporters"], queryFn: () => loadSupporters(), staleTime: 60_000 });
  const [error, setError] = useState<string | null>(null);
  const link = supportLink(child.supportCode);
  const summary = supporters.data?.[child.id];

  const newLink = useMutation({
    mutationFn: () => regenerate({ data: { childId: child.id } }),
    onMutate: () => setError(null),
    onError: (e) => setError(message(e)),
    onSuccess: (result) => {
      if (!result.ok) return setError(TRY_AGAIN);
      toast.success(`${child.firstName} has a new link. The old one no longer works.`);
      void queryClient.invalidateQueries({ queryKey: cgMeQuery.queryKey });
    },
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied.");
    } catch {
      toast.error("We couldn't copy the link. Select it and copy it by hand.");
    }
  };

  return (
    <div className="space-y-4 rounded-md border border-border p-3" data-testid="cg-child-sharing">
      {child.payoutGuardian ? <CGChildConsent child={child} /> : null}
      <div className="space-y-2">
        <Label htmlFor={`cg-share-${child.id}`}>Share with family</Label>
        <p className="text-xs text-muted-foreground">
          {child.firstName}'s personal link. Anyone who opens it supports {child.firstName} when they shop, whether or
          not {child.firstName} can be found by name.
        </p>
        <Input id={`cg-share-${child.id}`} readOnly value={link} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
            <Copy className="h-4 w-4" />
            Copy link
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={supportSmsHref(child.firstName, child.supportCode)}>
              <MessageSquare className="h-4 w-4" />
              Text message
            </a>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={child.payoutGuardian ? "" : "hidden"}
            disabled={newLink.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `Make a new link for ${child.firstName}? The current link will stop working. Family and friends who already joined stay connected.`,
                )
              ) {
                newLink.mutate();
              }
            }}
          >
            <RefreshCw className="h-4 w-4" />
            {newLink.isPending ? "Working…" : "Get a new link"}
          </Button>
        </div>
      </div>
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      <div className={child.payoutGuardian ? "text-sm" : "hidden"} data-testid="cg-child-supporters">
        <p className="font-semibold">
          Supporters: {summary?.count ?? 0}
          <span className="font-normal text-muted-foreground"> · {usd(summary?.total ?? 0)} contributed</span>
        </p>
        {summary && summary.supporters.length > 0 ? (
          <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
            {summary.supporters.map((s, i) => (
              <li key={`${s.name}-${i}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                <span className="truncate">{s.name}</span>
                <span className="tabular-nums">{usd(s.total)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
