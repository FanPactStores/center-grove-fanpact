import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { cgSaveDesignation } from "./cg-account.functions";
import { cgCatalogQuery, cgMeQuery, mePeople, type CGMe } from "./cg-account-queries";
import type { CGDesignationDTO } from "./cg-account-shared";
import { useCGSession } from "./cg-auth";
import { useCGSettings } from "./cg-settings";
import { CG_GENERAL_DESIGNATION, cgChoiceFromDesignation, cgCurrentDesignation, cgSupportCodeOf } from "./cg-designation";
import { cgResolveSupportCode } from "./cg-students.functions";
import { designateWithThanks, isFirstChoice, type CGThanksOptions } from "./cg-thanks";
import { announceCGThanks, browserHasChosen, markBrowserChosen } from "./cg-thanks-store";
import { clearDesignation, setDesignation, useDesignation, type Designation } from "./designation";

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
          queryClient.setQueryData<CGMe>(cgMeQuery.queryKey, (me) => (me ? { ...me, designation: choice, designationChosen: true } : me));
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
 * browser only. Resolves to whether the choice was saved. A saved choice is
 * followed by the thank-you panel (first choice) or the "Now supporting ... -
 * Undo" notice (later change), shown by the green bar.
 */
export function useCGDesignation() {
  const { designation: stored, isCustom } = useDesignation("center-grove");
  const { session } = useCGSession();
  const userId = session?.user.id ?? null;
  const me = useQuery({ ...cgMeQuery, enabled: userId !== null });
  const catalog = useQuery({ ...cgCatalogQuery, enabled: userId !== null });
  const people = me.data?.userId === userId ? mePeople(me.data) : [];
  const supportCode = cgSupportCodeOf(stored);
  const choice = cgChoiceFromDesignation(stored);
  const resolveCode = useServerFn(cgResolveSupportCode);
  const linkedStudent = useQuery({
    queryKey: ["cg", "designation-student", userId, choice?.targetId, supportCode],
    enabled: userId === null && supportCode !== null,
    staleTime: 0,
    refetchOnMount: "always",
    retry: false,
    queryFn: async () => {
      if (!supportCode) return null;
      const result = await resolveCode({ data: { code: supportCode } });
      return result.ok && result.student.id === choice?.targetId ? result.student : null;
    },
  });
  if (userId === null && linkedStudent.data) people.push({ ...linkedStudent.data, status: "verified" });
  const { leaguesOff } = useCGSettings();
  const designation = cgCurrentDesignation(stored, people, userId !== null ? catalog.data : undefined, { leaguesOff });
  const queryClient = useQueryClient();
  const saveAccount = useSaveCGAccountChoice();
  const [pending, setPending] = useState(false);
  const signedIn = session !== null;

  // What the shopper supports right now, read at click time.
  const account = me.data?.userId === userId ? me.data.designation : undefined;
  const latest = useRef({ designation, isCustom, account });
  latest.current = { designation, isCustom, account };

  const set = useCallback(
    async (next: Designation, options: CGThanksOptions = {}): Promise<boolean> => {
      setPending(true);
      try {
        const now = latest.current;
        const result = await designateWithThanks(next, options, {
          signedIn,
          saveAccount,
          // "No designation" is stored as no browser choice at all.
          setBrowser: (d) => (d.kind === "general" ? clearDesignation("center-grove") : setDesignation("center-grove", d)),
          previous: now.isCustom ? now.designation : CG_GENERAL_DESIGNATION,
          first: isFirstChoice({ signedIn, account: now.account, browserChose: now.isCustom || browserHasChosen() }),
          announce: announceCGThanks,
          markChosen: markBrowserChosen,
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
