import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { cgSaveDesignation } from "@/lib/cg-account.functions";
import { ALLIANCE_FUND_NAME, type CGCatalog } from "@/lib/cg-account-queries";
import type { CGChildDTO, CGDesignationDTO, CGDesignationType } from "@/lib/cg-account-shared";
import { CGNotice, cgButtonStyle } from "./CGAccountUI";
import { CGTeamSelect, cgSelectClass } from "./CGTeamSelect";

const OPTIONS: Array<{ type: CGDesignationType; label: string; hint: string }> = [
  { type: "alliance", label: "The Alliance fund", hint: ALLIANCE_FUND_NAME },
  { type: "program", label: "A program", hint: "Baseball, Choral Arts, Aquatics and more" },
  { type: "team", label: "A team", hint: "One specific team or ensemble" },
  { type: "child", label: "My child", hint: "Your own child, once they're on your account" },
];

/** "Who are you supporting?" — saved to the guardian's account. */
export function CGDesignationForm({
  catalog,
  children,
  current,
  submitLabel = "Save",
  onSaved,
  onChooseNewChild,
}: {
  catalog: CGCatalog;
  children: CGChildDTO[];
  current: CGDesignationDTO | null;
  submitLabel?: string;
  onSaved: (type: CGDesignationType) => void;
  /** When set, "My child" with no children yet hands over to the add-child step. */
  onChooseNewChild?: () => void;
}) {
  const queryClient = useQueryClient();
  const save = useServerFn(cgSaveDesignation);
  const eligible = children.filter((c) => c.status !== "rejected");

  const [type, setType] = useState<CGDesignationType>(current?.type ?? "alliance");
  const [program, setProgram] = useState(
    current?.type === "program" ? (current.targetId ?? "") : (catalog.programs[0]?.slug ?? ""),
  );
  const [team, setTeam] = useState(current?.type === "team" ? (current.targetId ?? "") : "");
  const [child, setChild] = useState(
    current?.type === "child" ? (current.targetId ?? "") : (eligible[0]?.id ?? ""),
  );
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (input: { type: CGDesignationType; targetId: string | null }) => save({ data: input }),
    onMutate: () => setError(null),
    onError: (e) =>
      setError(e instanceof Error && e.message ? e.message : "Something went wrong. Please try again."),
    onSuccess: (result, input) => {
      if (!result.ok) {
        setError("That choice isn't available. Please pick another.");
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["cg", "me"] });
      onSaved(input.type);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (type === "alliance") return mutation.mutate({ type, targetId: null });
    if (type === "program") {
      if (!program) return setError("Choose a program.");
      return mutation.mutate({ type, targetId: program });
    }
    if (type === "team") {
      if (!team) return setError("Choose a team.");
      return mutation.mutate({ type, targetId: team });
    }
    if (eligible.length === 0) {
      if (onChooseNewChild) return onChooseNewChild();
      return setError("Add your child first, then choose them here.");
    }
    if (!child) return setError("Choose a child.");
    return mutation.mutate({ type, targetId: child });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}
      <fieldset className="space-y-2">
        <legend className="sr-only">Who are you supporting?</legend>
        {OPTIONS.map((o) => {
          const active = type === o.type;
          return (
            <div
              key={o.type}
              className="rounded-xl border p-3"
              style={{ borderColor: active ? "var(--brand-accent)" : "var(--border)" }}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="radio"
                  name="cg-designation-type"
                  value={o.type}
                  checked={active}
                  onChange={() => {
                    setType(o.type);
                    setError(null);
                  }}
                  className="mt-1"
                />
                <span>
                  <span className="block text-sm font-semibold">{o.label}</span>
                  <span className="block text-xs text-muted-foreground">{o.hint}</span>
                </span>
              </label>
              {active && o.type === "program" && (
                <select
                  aria-label="Program"
                  value={program}
                  onChange={(e) => setProgram(e.target.value)}
                  className={`${cgSelectClass} mt-3`}
                >
                  {catalog.programs.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              {active && o.type === "team" && (
                <div className="mt-3">
                  <CGTeamSelect
                    id="cg-designation-team"
                    catalog={catalog}
                    value={team}
                    onChange={setTeam}
                    includeStudentOnly={false}
                  />
                </div>
              )}
              {active && o.type === "child" && eligible.length > 0 && (
                <select
                  aria-label="Child"
                  value={child}
                  onChange={(e) => setChild(e.target.value)}
                  className={`${cgSelectClass} mt-3`}
                >
                  {eligible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                    </option>
                  ))}
                </select>
              )}
              {active && o.type === "child" && eligible.length === 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {onChooseNewChild
                    ? "Next, we'll ask for your child's name."
                    : "Add your child below first, then come back and choose them."}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      <Button type="submit" disabled={mutation.isPending} style={cgButtonStyle}>
        {mutation.isPending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
