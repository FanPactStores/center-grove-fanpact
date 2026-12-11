import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { cgSaveDesignation } from "./cg-account.functions";
import { cgMeQuery, type CGMe } from "./cg-account-queries";
import type { CGDesignationDTO } from "./cg-account-shared";
import { useCGSession } from "./cg-auth";
import { cgCurrentDesignation, designateCG } from "./cg-designation";
import { setDesignation, useDesignation, type Designation } from "./designation";

const SAVE_FAILED = "We couldn't save your choice right now. Please try again.";

/** Saves a choice to the signed-in family's account and keeps the cached account data in step. */
export function useSaveCGAccountChoice() {
  const queryClient = useQueryClient();
  const save = useServerFn(cgSaveDesignation);
  return useCallback(
    async (choice: CGDesignationDTO, supportCode?: string): Promise<{ ok: boolean }> => {
      const result = await save({ data: supportCode ? { ...choice, supportCode } : choice });
      if (result.ok) {
        if (choice.type === "child") {
          // A newly joined student must be in the account data before anything reads the new choice.
          await queryClient.invalidateQueries({ queryKey: cgMeQuery.queryKey });
        } else {
          queryClient.setQueryData<CGMe>(cgMeQuery.queryKey, (me) => (me ? { ...me, designation: choice } : me));
        }
      }
      return result;
    },
    [queryClient, save],
  );
}

/**
 * The Center Grove designation for every Designate control. Signed in, `set`
 * saves the account choice and the everyday one together; signed out, the
 * browser only. Resolves to whether the choice was saved.
 */
export function useCGDesignation() {
  const { designation: stored, isCustom } = useDesignation("center-grove");
  const designation = cgCurrentDesignation(stored);
  const { session } = useCGSession();
  const queryClient = useQueryClient();
  const saveAccount = useSaveCGAccountChoice();
  const [pending, setPending] = useState(false);
  const signedIn = session !== null;

  const set = useCallback(
    async (next: Designation): Promise<boolean> => {
      setPending(true);
      try {
        const result = await designateCG(next, {
          signedIn,
          saveAccount,
          setBrowser: (d) => setDesignation("center-grove", d),
        });
        if (!result.ok) {
          toast.error(result.reason === "invalid_target" ? "That choice isn't available. Please pick another." : SAVE_FAILED);
          return false;
        }
        if (signedIn) void queryClient.invalidateQueries({ queryKey: cgMeQuery.queryKey });
        return true;
      } catch {
        toast.error(SAVE_FAILED);
        return false;
      } finally {
        setPending(false);
      }
    },
    [queryClient, saveAccount, signedIn],
  );

  return { designation, isCustom, set, pending, signedIn };
}
