import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { cgCheckChild, cgConfirmChild } from "@/lib/cg-account.functions";
import { cgMeQuery, mePeople, type CGCatalog } from "@/lib/cg-account-queries";
import { cgChildCanEarn, tidyName, type CGChildDTO } from "@/lib/cg-account-shared";
import { childLinkedChoice, supportInsteadQuestion } from "@/lib/cg-checkout";
import { cgChildDesignation, cgCurrentDesignation, cgDesignationFromChoice } from "@/lib/cg-designation";
import { useCGDesignation } from "@/lib/cg-designation-hooks";
import {
  CG_CLAIM_LIMITED_MESSAGE,
  CG_CLAIM_PROBLEM_MESSAGE,
  CG_NO_CODE_HINT,
  formatClaimCode,
  isClaimCode,
  normalizeClaimCode,
} from "@/lib/cg-claim";
import { cgClaimChild } from "@/lib/cg-claim.functions";
import { clearClaimCode } from "@/lib/cg-claim-store";
import { CG_GRADES, gradeLabel } from "@/lib/cg-schools";
import { CGNotice, cgButtonStyle } from "./CGAccountUI";
import { CGChildSchoolForm, cgSelectClass } from "./CGChildSchoolForm";
import { CGChildConsent } from "./CGStudents";

const PENDING_MESSAGE =
  "Thanks! A program admin will confirm this link. Contributions are saved in the meantime.";
export const CG_GUARDIAN_CHECKBOX = "I am this student's parent or legal guardian";

type Phase =
  | { k: "code"; note?: string }
  | { k: "nocode"; note?: string }
  | { k: "confirm"; firstName: string; lastName: string }
  | { k: "school"; child: CGChildDTO; note: string }
  | { k: "none" };

/**
 * "Add your child". The main way is the family code from the school: a valid,
 * unused code verifies the child at once and sets the school. "I don't have a
 * code" keeps the name check against the private roster, where only the name
 * the guardian typed is ever shown back.
 */
export function CGAddChild({
  catalog,
  initialCode,
  onChildSaved,
  onDone,
  returnTo,
}: {
  catalog: CGCatalog;
  /** A code from a claim link, already filled in. */
  initialCode?: string;
  /** Called as soon as a child is on the account (verified or pending). */
  onChildSaved?: (child: CGChildDTO) => void;
  /** Called once the guardian has saved this child's school. */
  onDone?: () => void;
  /** Where the thank-you panel's "Start shopping" leads when the family was headed somewhere. */
  returnTo?: string;
}) {
  const queryClient = useQueryClient();
  const check = useServerFn(cgCheckChild);
  const confirm = useServerFn(cgConfirmChild);
  const claim = useServerFn(cgClaimChild);

  const [code, setCode] = useState(initialCode ? formatClaimCode(initialCode) : "");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [grade, setGrade] = useState("");
  const [guardian, setGuardian] = useState(false);
  const [phase, setPhase] = useState<Phase>({ k: "code" });
  const [error, setError] = useState<string | null>(null);
  const [codeProblem, setCodeProblem] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["cg", "me"] });
  // The request itself failed (no answer from the server). What was typed stays in place for a retry.
  const fail = (e: unknown) => {
    console.error("[cg] add child: request failed", e);
    setError("We couldn't reach Center Grove just now. Nothing was lost — please try again.");
  };
  // The server answered, but one of its steps failed.
  const stepFailed = (step: string, message: string) => {
    console.error(`[cg] add child failed at step: ${step}`);
    setError(message);
  };

  // Choose once: a newly linked child becomes the designation only when the account never chose;
  // otherwise the family is asked once whether to switch.
  const { set: designate, pending: designating } = useCGDesignation();
  const [ask, setAsk] = useState<{ child: CGChildDTO; current: string } | null>(null);
  const linked = async (child: CGChildDTO) => {
    let me;
    try {
      me = await queryClient.fetchQuery({ ...cgMeQuery, staleTime: 0 });
    } catch {
      return; // Unknown account state: nothing is changed.
    }
    const decision = childLinkedChoice({
      chosen: me.designationChosen,
      current: me.designation,
      childId: child.id,
      canEarn: cgChildCanEarn(child),
    });
    if (decision === "set") {
      void designate(cgChildDesignation(child), { celebrate: true, ...(returnTo ? { returnTo } : {}) });
    } else if (decision === "ask") {
      const people = mePeople(me);
      const current = cgCurrentDesignation(cgDesignationFromChoice(me.designation, people), people, catalog).name;
      setAsk({ child, current });
    }
  };

  const saved = (child: CGChildDTO, note: string, justLinked = true) => {
    setPhase({ k: "school", child, note });
    void refresh();
    onChildSaved?.(child);
    if (justLinked) void linked(child);
  };
  const clear = () => {
    setError(null);
    setCodeProblem(null);
  };

  const claimMutation = useMutation({
    mutationFn: (input: { code: string; firstName: string; lastName: string; grade: string }) =>
      claim({ data: { ...input, guardianConfirmed: true } }),
    onMutate: clear,
    onError: fail,
    onSuccess: (result) => {
      if (result.outcome === "verified") {
        // The code is used up: forget it here and on the account.
        clearClaimCode();
        void supabase.auth.updateUser({ data: { cg_claim_code: null } });
        setCode("");
        saved(result.child, `${result.child.firstName} ${result.child.lastName} is verified and linked to your account.`);
      } else if (result.outcome === "exists") {
        saved(result.child, `${result.child.firstName} ${result.child.lastName} is already verified on your account. Your code was not used.`, false);
      } else if (result.outcome === "invalid") {
        setCodeProblem(
          `${CG_CLAIM_PROBLEM_MESSAGE[result.reason]}${
            result.attemptsLeft > 0 ? "" : " That was your last try for the next 15 minutes."
          }`,
        );
      } else if (result.outcome === "limited") setCodeProblem(CG_CLAIM_LIMITED_MESSAGE);
      else if (result.outcome === "grade") {
        setError("The school this code is for doesn't teach that grade. Check the grade and try again. Your code was not used.");
      } else if (result.outcome === "error") setError(result.message);
      else setError("Please confirm your email address first, then try again.");
    },
  });

  const checkMutation = useMutation({
    mutationFn: (input: { firstName: string; lastName: string }) => check({ data: { ...input, guardianConfirmed: true } }),
    onMutate: clear,
    onError: fail,
    onSuccess: (result, input) => {
      if (result.outcome === "match") setPhase({ k: "confirm", ...input });
      else if (result.outcome === "pending") saved(result.child, PENDING_MESSAGE);
      else if (result.outcome === "exists") {
        saved(result.child, `${result.child.firstName} ${result.child.lastName} is already on your account.`, false);
      } else if (result.outcome === "none") setPhase({ k: "none" });
      else if (result.outcome === "error") stepFailed(result.step, result.message);
      else setError("Please confirm your email address first, then try again.");
    },
  });

  const confirmMutation = useMutation({
    mutationFn: (input: { firstName: string; lastName: string }) => confirm({ data: { ...input, guardianConfirmed: true } }),
    onMutate: clear,
    onError: fail,
    onSuccess: (result) => {
      if (result.outcome === "saved") {
        saved(
          result.child,
          result.child.status === "verified"
            ? `${result.child.firstName} ${result.child.lastName} is verified and linked to your account.`
            : PENDING_MESSAGE,
        );
      } else if (result.outcome === "none") setPhase({ k: "none" });
      else if (result.outcome === "error") stepFailed(result.step, result.message);
      else setError("Please confirm your email address first, then try again.");
    },
  });

  const reset = (next: Phase = { k: "code" }) => {
    setFirstName("");
    setLastName("");
    setGrade("");
    setGuardian(false);
    clear();
    setPhase(next);
  };
  const noCode = () => {
    clear();
    setPhase({ k: "nocode" });
  };

  const name = () => ({ firstName: tidyName(firstName), lastName: tidyName(lastName) });

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    clear();
    const input = name();
    if (!isClaimCode(code)) {
      setCodeProblem("A family code has 8 letters and numbers, like ABCD-2345. Check it against your school's letter.");
      return;
    }
    if (!input.firstName || !input.lastName) return setError("Enter your child's first and last name.");
    if (!grade) return setError("Choose your child's grade.");
    if (!guardian) return setError(`Please tick "${CG_GUARDIAN_CHECKBOX}".`);
    claimMutation.mutate({ code: normalizeClaimCode(code), ...input, grade });
  };

  const submitName = (e: FormEvent) => {
    e.preventDefault();
    clear();
    const input = name();
    if (!input.firstName || !input.lastName) return setError("Enter your child's first and last name.");
    if (!guardian) return setError(`Please tick "${CG_GUARDIAN_CHECKBOX}".`);
    checkMutation.mutate(input);
  };

  const nameFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="cg-child-first">Child's first name</Label>
        <Input
          id="cg-child-first"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          maxLength={60}
          autoComplete="off"
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cg-child-last">Child's last name</Label>
        <Input
          id="cg-child-last"
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
          maxLength={60}
          autoComplete="off"
          required
        />
      </div>
    </div>
  );
  const guardianBox = (
    <label className="flex min-h-9 cursor-pointer items-start gap-2 text-sm">
      <input type="checkbox" className="mt-1" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} required />
      <span>{CG_GUARDIAN_CHECKBOX}</span>
    </label>
  );

  return (
    <div className="space-y-4" data-testid="cg-add-child">
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      {ask ? (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="cg-support-instead-title"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
          data-testid="cg-support-instead"
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-[var(--surface)] p-6 text-foreground shadow-2xl">
            <h2 id="cg-support-instead-title" className="font-display text-2xl tracking-tight">
              {supportInsteadQuestion(ask.child.firstName, ask.current)}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Your choice applies to everyday shopping and the Pantry Drive. You can change it any time.
            </p>
            <div className="mt-5 grid gap-2">
              <Button
                disabled={designating}
                style={cgButtonStyle}
                className="h-auto whitespace-normal py-2.5"
                onClick={() => {
                  const { child } = ask;
                  setAsk(null);
                  void designate(cgChildDesignation(child));
                }}
              >
                Support {ask.child.firstName}
              </Button>
              <Button variant="outline" className="h-auto whitespace-normal py-2.5" onClick={() => setAsk(null)}>
                Keep {ask.current}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {phase.k === "code" && (
        <form onSubmit={submitCode} className="space-y-4" noValidate>
          {phase.note ? <CGNotice>{phase.note}</CGNotice> : null}
          <div className="space-y-1.5">
            <Label htmlFor="cg-claim-code">Enter the family code from your school</Label>
            <Input
              id="cg-claim-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={20}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXX-XXXX"
              className="font-mono tracking-widest uppercase"
              aria-describedby="cg-claim-code-help"
            />
            <p id="cg-claim-code-help" className="text-xs text-muted-foreground">
              It's on the letter or card from your school office. One code per child.
            </p>
          </div>
          {codeProblem ? (
            <CGNotice tone="error">
              <p>{codeProblem}</p>
              <p className="mt-1">{CG_NO_CODE_HINT}</p>
            </CGNotice>
          ) : null}
          {nameFields}
          <div className="space-y-1.5">
            <Label htmlFor="cg-child-grade">Grade</Label>
            <select id="cg-child-grade" value={grade} onChange={(e) => setGrade(e.target.value)} className={cgSelectClass}>
              <option value="">Choose a grade</option>
              {CG_GRADES.map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">Your code sets the school.</p>
          </div>
          {guardianBox}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={claimMutation.isPending} style={cgButtonStyle}>
              {claimMutation.isPending ? "Checking…" : "Link my child"}
            </Button>
            <Button type="button" variant="link" className="px-0" onClick={noCode}>
              I don't have a code
            </Button>
          </div>
        </form>
      )}

      {phase.k === "nocode" && (
        <form onSubmit={submitName} className="space-y-4" noValidate>
          {phase.note ? <CGNotice>{phase.note}</CGNotice> : null}
          <p className="text-sm text-muted-foreground">
            No code? Type your child's name exactly as the school has it and we'll check it against the school's list.
          </p>
          {nameFields}
          {guardianBox}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={checkMutation.isPending} style={cgButtonStyle}>
              {checkMutation.isPending ? "Checking…" : "Find my child"}
            </Button>
            <Button
              type="button"
              variant="link"
              className="px-0"
              onClick={() => {
                clear();
                setPhase({ k: "code" });
              }}
            >
              I have a family code
            </Button>
          </div>
        </form>
      )}

      {phase.k === "confirm" && (
        <div className="space-y-4">
          <p className="text-base font-semibold">
            We found {phase.firstName} {phase.lastName}. Is this your child?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={confirmMutation.isPending}
              style={cgButtonStyle}
              onClick={() =>
                confirmMutation.mutate({ firstName: phase.firstName, lastName: phase.lastName })
              }
            >
              {confirmMutation.isPending ? "Saving…" : "Yes"}
            </Button>
            <Button
              variant="outline"
              disabled={confirmMutation.isPending}
              onClick={() => reset({ k: "nocode", note: "No problem — nothing was added." })}
            >
              No
            </Button>
          </div>
        </div>
      )}

      {phase.k === "none" && (
        <div className="space-y-4">
          <CGNotice tone="error">
            We couldn't find your child. Email{" "}
            <a href="mailto:info@fanpact.net" className="font-semibold underline">
              info@fanpact.net
            </a>{" "}
            with your child's name and school.
          </CGNotice>
          <Button variant="outline" onClick={() => reset({ k: "nocode" })}>
            Try another name
          </Button>
        </div>
      )}

      {phase.k === "school" && (
        <div className="space-y-4">
          <CGNotice tone={phase.child.status === "verified" ? "success" : "info"}>{phase.note}</CGNotice>
          {phase.child.payoutGuardian ? (
            <>
              <CGChildConsent child={phase.child} />
              <p className="text-sm font-semibold">
                {phase.child.schoolSlug
                  ? `Check ${phase.child.firstName}'s grade and choose where ${phase.child.firstName}'s 20% goes:`
                  : `Which school does ${phase.child.firstName} attend?`}
              </p>
              <CGChildSchoolForm
                catalog={catalog}
                child={phase.child}
                onSaved={() => {
                  void refresh();
                  reset();
                  onDone?.();
                }}
              />
            </>
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                reset();
                onDone?.();
              }}
            >
              Done
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
