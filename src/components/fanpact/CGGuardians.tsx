import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CGChildDTO } from "@/lib/cg-account-shared";
import { inviteLink, inviteMailHref } from "@/lib/cg-guardians";
import { cgChildGuardians, cgHandOverPayout, cgInviteGuardian } from "@/lib/cg-guardians.functions";
import { CGNotice } from "./CGAccountUI";

const TRY_AGAIN = "Something went wrong. Please try again.";
export const cgGuardiansKey = ["cg", "guardians"] as const;

/**
 * A verified child's guardians on the dashboard: who the payout guardian is,
 * "Add another guardian" (an invite link) and handing the payout role over.
 */
export function CGChildGuardians({ child }: { child: CGChildDTO }) {
  const queryClient = useQueryClient();
  const load = useServerFn(cgChildGuardians);
  const invite = useServerFn(cgInviteGuardian);
  const handOver = useServerFn(cgHandOverPayout);
  const guardians = useQuery({ queryKey: cgGuardiansKey, queryFn: () => load(), staleTime: 30_000 });
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const others = guardians.data?.[child.id]?.others ?? [];
  const payout = others.find((o) => o.payout);
  const id = `cg-guardian-${child.id}`;

  const create = useMutation({
    mutationFn: () => invite({ data: { childId: child.id, email: email.trim() } }),
    onMutate: () => setError(null),
    onError: () => setError("Check the email address, or leave it empty to just copy the link."),
    onSuccess: (result) => {
      if (result.ok) return setToken(result.token);
      setError(
        result.reason === "full"
          ? `${child.firstName} already has the most guardians an account can hold.`
          : result.reason === "not_verified"
            ? `${child.firstName} must be verified before another guardian can be added.`
            : "Only the payout guardian can add another guardian.",
      );
    },
  });
  const transfer = useMutation({
    mutationFn: (toUserId: string) => handOver({ data: { childId: child.id, toUserId } }),
    onMutate: () => setError(null),
    onError: () => setError(TRY_AGAIN),
    onSuccess: (result) => {
      if (!result.ok) return setError("We couldn't hand over the payout role. Please reload and try again.");
      toast.success(`Payouts for ${child.firstName} now go to the other guardian.`);
      void queryClient.invalidateQueries({ queryKey: ["cg", "me"] });
      void queryClient.invalidateQueries({ queryKey: cgGuardiansKey });
    },
  });

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Invite link copied.");
    } catch {
      toast.error("We couldn't copy the link. Select it and copy it by hand.");
    }
  };

  return (
    <div className="space-y-3 rounded-md border border-border p-3 text-sm" data-testid="cg-child-guardians">
      <p className="font-semibold">Guardians</p>
      <p className="text-xs text-muted-foreground" data-testid="cg-payout-guardian">
        {child.payoutGuardian
          ? `You are ${child.firstName}'s payout guardian: payouts for ${child.firstName} go to you.`
          : `Payouts for ${child.firstName} go to the payout guardian${payout?.email ? ` (${payout.email})` : ""}. Only the payout guardian can change the sharing box and the school share.`}
      </p>
      {others.filter((o) => !o.payout).length > 0 ? (
        <ul className="divide-y divide-border rounded-md border border-border">
          {others
            .filter((o) => !o.payout)
            .map((o) => (
              <li key={o.userId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-2">
                <span className="min-w-0 truncate">{o.email || "Another guardian"}</span>
                {child.payoutGuardian ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    disabled={transfer.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Make ${o.email || "this guardian"} the payout guardian for ${child.firstName}? Payouts for ${child.firstName} will go to them, and only they will be able to change the sharing box and the school share.`,
                        )
                      ) {
                        transfer.mutate(o.userId);
                      }
                    }}
                  >
                    Make payout guardian
                  </Button>
                ) : null}
              </li>
            ))}
        </ul>
      ) : null}
      {error ? <CGNotice tone="error">{error}</CGNotice> : null}

      {child.payoutGuardian ? (
        token ? (
          <div className="space-y-2" data-testid="cg-guardian-invite">
            <Label htmlFor={`${id}-link`}>Invite link (works once, for 14 days)</Label>
            <Input id={`${id}-link`} readOnly value={inviteLink(token)} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void copy(inviteLink(token))}>
                <Copy className="h-4 w-4" />
                Copy link
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={inviteMailHref(email, child.firstName, token)}>
                  <Mail className="h-4 w-4" />
                  Send by email
                </a>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setToken(null);
                  setEmail("");
                  setAdding(false);
                }}
              >
                Done
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">"Send by email" opens your own email app with the invite ready to send.</p>
          </div>
        ) : adding ? (
          <div className="space-y-2">
            <Label htmlFor={`${id}-email`}>Other guardian's email (optional)</Label>
            <Input
              id={`${id}-email`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
              maxLength={200}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" disabled={create.isPending} onClick={() => create.mutate()}>
                {create.isPending ? "Working…" : "Create invite link"}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
            Add another guardian
          </Button>
        )
      ) : null}
    </div>
  );
}
