import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { hasCGConfirmationLinkError } from "@/lib/cg-email-confirmation";

/**
 * Sign-in gate for Center Grove account pages. The session lives in the
 * browser, so this subtree renders client-side only. Every server function
 * these pages call checks the caller again on its own.
 */
export const Route = createFileRoute("/center-grove/_authed")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (hasCGConfirmationLinkError(location.search, location.hash)) {
      throw redirect({
        to: "/center-grove/sign-in",
        search: { confirmation: "invalid" },
        hash: "",
        replace: true,
      });
    }
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/center-grove/sign-in" });
    return { userId: data.user.id };
  },
  component: () => <Outlet />,
});
