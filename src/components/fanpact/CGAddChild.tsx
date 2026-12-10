import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cgCheckChild, cgConfirmChild, cgSetChildTeam } from "@/lib/cg-account.functions";
import { childTeamKey, type CGCatalog } from "@/lib/cg-account-queries";
import { tidyName, type CGChildDTO } from "@/lib/cg-account-shared";
import { CGNotice, cgButtonStyle } from "./CGAccountUI";
import { CGTeamSelect } from "./CGTeamSelect";

const PENDING_MESSAGE =
  "Thanks! A program admin will confirm this link. Contributions are saved in the meantime.";

type Phase =
  | { k: "form"; note?: string }
  | { k: "confirm"; firstName: string; lastName: string }
  | { k: "team"; child: CGChildDTO; note: string }
  | { k: "none" };

/**
 * "Add your child": the guardian types a name, the server checks the private
 * roster, and only the name the guardian typed is ever shown back.
 */
export function CGAddChild({
  catalog,
  onChildSaved,
  onDone,
}: {
  catalog: CGCatalog;
  /** Called as soon as a child is on the account (verified or pending). */
  onChildSaved?: (child: CGChildDTO) => void;
  /** Called once the guardian has finished with this child (team saved or skipped). */
  onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const check = useServerFn(cgCheckChild);
  const confirm = useServerFn(cgConfirmChild);
  const setTeam = useServerFn(cgSetChildTeam);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phase, setPhase] = useState<Phase>({ k: "form" });
  const [team, setTeamValue] = useState("");
  const [error, setError] = useState<string | null>(null);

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

  const saved = (child: CGChildDTO, note: string) => {
    setTeamValue(childTeamKey(child));
    setPhase({ k: "team", child, note });
    void refresh();
    onChildSaved?.(child);
  };

  const checkMutation = useMutation({
    mutationFn: (input: { firstName: string; lastName: string }) => check({ data: input }),
    onMutate: () => setError(null),
    onError: fail,
    onSuccess: (result, input) => {
      if (result.outcome === "match") setPhase({ k: "confirm", ...input });
      else if (result.outcome === "pending") saved(result.child, PENDING_MESSAGE);
      else if (result.outcome === "exists") {
        saved(result.child, `${result.child.firstName} ${result.child.lastName} is already on your account.`);
      } else if (result.outcome === "none") setPhase({ k: "none" });
      else if (result.outcome === "error") stepFailed(result.step, result.message);
      else setError("Please confirm your email address first, then try again.");
    },
  });

  const confirmMutation = useMutation({
    mutationFn: (input: { firstName: string; lastName: string }) => confirm({ data: input }),
    onMutate: () => setError(null),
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

  const teamMutation = useMutation({
    mutationFn: (input: { childId: string; team: string | null }) => setTeam({ data: input }),
    onMutate: () => setError(null),
    onError: (e) => {
      console.error("[cg] add child: saving the team failed", e);
      setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again.");
    },
    onSuccess: (result) => {
      if (!result.ok) {
        setError("That team isn't available. Please pick another.");
        return;
      }
      void refresh();
      reset();
      onDone?.();
    },
  });

  const reset = (note?: string) => {
    setFirstName("");
    setLastName("");
    setTeamValue("");
    setError(null);
    setPhase(note ? { k: "form", note } : { k: "form" });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = { firstName: tidyName(firstName), lastName: tidyName(lastName) };
    if (!input.firstName || !input.lastName) {
      setError("Enter your child's first and last name.");
      return;
    }
    checkMutation.mutate(input);
  };

  return (
    <div className="space-y-4">
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}

      {phase.k === "form" && (
        <form onSubmit={submit} className="space-y-4">
          {phase.note ? <CGNotice>{phase.note}</CGNotice> : null}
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
          <Button type="submit" disabled={checkMutation.isPending} style={cgButtonStyle}>
            {checkMutation.isPending ? "Checking…" : "Find my child"}
          </Button>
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
              onClick={() => reset("No problem — nothing was added.")}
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
            with your child's name and team.
          </CGNotice>
          <Button variant="outline" onClick={() => reset()}>
            Try another name
          </Button>
        </div>
      )}

      {phase.k === "team" && (
        <div className="space-y-4">
          <CGNotice tone={phase.child.status === "verified" ? "success" : "info"}>{phase.note}</CGNotice>
          <div className="space-y-1.5">
            <Label htmlFor="cg-new-child-team">
              Which team is {phase.child.firstName} on?
            </Label>
            <CGTeamSelect id="cg-new-child-team" catalog={catalog} value={team} onChange={setTeamValue} />
            <p className="text-xs text-muted-foreground">One team per child. You can change it later.</p>
          </div>
          <Button
            disabled={teamMutation.isPending}
            style={cgButtonStyle}
            onClick={() => teamMutation.mutate({ childId: phase.child.id, team: team || null })}
          >
            {teamMutation.isPending ? "Saving…" : "Save team"}
          </Button>
        </div>
      )}
    </div>
  );
}
