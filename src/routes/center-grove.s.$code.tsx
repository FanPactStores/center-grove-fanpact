import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { CGCard, CGNotice, CGPageShell, cgButtonStyle } from "@/components/fanpact/CGAccountUI";
import { Button } from "@/components/ui/button";
import { useCGSession } from "@/lib/cg-auth";
import { cgChildSplitLabel, cgStudentDesignation } from "@/lib/cg-designation";
import { useCGDesignation } from "@/lib/cg-designation-hooks";
import { cgResolveSupportCode } from "@/lib/cg-students.functions";

/**
 * A student's permanent personal support link: /center-grove/s/[CODE].
 * Opening it, signed in or not, sets the designation to that student.
 * Keep this address format stable; QR codes and partner links will use it.
 */
export const Route = createFileRoute("/center-grove/s/$code")({
  head: () => ({
    meta: [
      { title: "Support a student — Center Grove × FanPact" },
      { name: "description", content: "Open a family's personal link to support their student when you shop Center Grove." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Support a Center Grove student" },
      { property: "og:description", content: "Shop the brands you already buy and support a Center Grove student." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SupportLinkPage,
});

function SupportLinkPage() {
  const { code } = Route.useParams();
  const { ready, session } = useCGSession();
  const { set } = useCGDesignation();
  const resolve = useServerFn(cgResolveSupportCode);
  const lookup = useQuery({
    queryKey: ["cg", "support-code", code],
    queryFn: () => resolve({ data: { code } }),
    staleTime: Infinity,
    retry: false,
  });
  const applied = useRef<string | null>(null);
  const [saved, setSaved] = useState<boolean | null>(null);
  const result = lookup.data;

  useEffect(() => {
    // Wait until we know whether someone is signed in, so the account is updated too.
    if (!ready || !result?.ok || applied.current === result.code) return;
    applied.current = result.code;
    void set(cgStudentDesignation(result.student, result.code)).then(setSaved);
  }, [ready, result, set]);

  const student = result?.ok ? result.student : null;

  return (
    <CGPageShell
      eyebrow="Center Grove"
      title={student ? `You're supporting ${student.label}` : "Support a student"}
      {...(student ? { intro: `${cgChildSplitLabel(student.firstName)}, on every purchase.` } : {})}
    >
      <CGCard>
        {lookup.isPending ? <p className="text-sm text-muted-foreground">Opening the link…</p> : null}
        {lookup.isError ? <CGNotice tone="error">We couldn't open this link just now. Please try again.</CGNotice> : null}
        {result && !result.ok ? (
          <CGNotice tone="error">
            {result.reason === "limited"
              ? "That's a lot of tries in a short time. Please wait a few minutes and try again."
              : "This link isn't active. Ask the family for their current link."}
          </CGNotice>
        ) : null}
        {student ? (
          <div className="space-y-4" data-testid="cg-support-link">
            {saved === false ? (
              <CGNotice tone="error">We couldn't save this to your account. Please reload the page to try again.</CGNotice>
            ) : (
              <CGNotice tone="success">
                {student.line} is now your designation{session ? " for everyday shopping and the Pantry Drive" : " on this device"}.
              </CGNotice>
            )}
            <p className="text-sm text-muted-foreground">
              Shop the brands you already buy. There is no extra cost, and you can change your designation at any time
              from the bar at the top.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild style={cgButtonStyle}>
                <Link to="/center-grove/shop">Shop everyday products</Link>
              </Button>
              {session ? null : (
                <Button asChild variant="outline">
                  <Link to="/center-grove/register">Create an account</Link>
                </Button>
              )}
            </div>
          </div>
        ) : null}
        {result && !result.ok ? (
          <Link to="/center-grove" className="mt-4 inline-block text-sm font-semibold underline">
            Go to the Center Grove storefront
          </Link>
        ) : null}
      </CGCard>
    </CGPageShell>
  );
}
