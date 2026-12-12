import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  acceptGuardianInvite,
  createGuardianInvite,
  handOverPayout,
  newInviteToken,
  previewInvite,
  type CGAcceptInviteResult,
  type CGCreateInviteResult,
  type CGHandOverResult,
  type CGInvitePreview,
} from "./cg-guardians";
import { cgGuardianStore, myChildGuardians, type CGChildGuardiansDTO } from "./cg-guardians.server";

/** The signed-in guardian's role for each of their children, and the other guardians. */
export const cgChildGuardians = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }): Promise<Record<string, CGChildGuardiansDTO>> => myChildGuardians(context.userId));

/** "Add another guardian": makes a one-time invite link (payout guardian of a verified child only). */
export const cgInviteGuardian = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ childId: z.string().uuid(), email: z.union([z.literal(""), z.string().trim().email().max(200)]) }).parse(d),
  )
  .handler(({ data, context }): Promise<CGCreateInviteResult> => {
    const token = newInviteToken(crypto.getRandomValues(new Uint8Array(32)));
    return createGuardianInvite(cgGuardianStore, context.userId, { ...data, token }, Date.now());
  });

const tokenInput = z.object({ token: z.string().trim().min(1).max(60) });

export const cgPreviewGuardianInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => tokenInput.parse(d))
  .handler(({ data, context }): Promise<CGInvitePreview> => previewInvite(cgGuardianStore, context.userId, data.token, Date.now()));

export const cgAcceptGuardianInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => tokenInput.parse(d))
  .handler(
    ({ data, context }): Promise<CGAcceptInviteResult> =>
      acceptGuardianInvite(cgGuardianStore, context.userId, data.token, Date.now()),
  );

/** The payout guardian hands the payout role to another guardian of the same child. */
export const cgHandOverPayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ childId: z.string().uuid(), toUserId: z.string().uuid() }).parse(d))
  .handler(
    ({ data, context }): Promise<CGHandOverResult> =>
      handOverPayout(cgGuardianStore, context.userId, data.childId, data.toUserId),
  );
