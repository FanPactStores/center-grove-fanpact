import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CGCard, CGNotice, CGPageShell } from "@/components/fanpact/CGAccountUI";
import { CGDriveOrderDetails } from "@/components/fanpact/CGDriveOrderDetails";
import { cgVerifyDriveCheckout } from "@/lib/cg-drive-order.functions";

type ConfirmationSearch = { order?: string; session_id?: string };

export const Route = createFileRoute("/center-grove/_authed/pantry-drive/confirmation")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): ConfirmationSearch => ({
    ...(typeof search["order"] === "string" ? { order: search["order"] } : {}),
    ...(typeof search["session_id"] === "string" ? { session_id: search["session_id"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Pantry Drive order confirmed — Center Grove × FanPact" },
      { name: "description", content: "Your Center Grove Pantry Drive order receipt and pickup details." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Pantry Drive order confirmed — Center Grove × FanPact" },
      { property: "og:description", content: "Your Center Grove Pantry Drive order receipt and pickup details." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DriveConfirmationPage,
});

function DriveConfirmationPage() {
  const { order, session_id: sessionId } = Route.useSearch();
  const verify = useServerFn(cgVerifyDriveCheckout);
  const result = useQuery({
    queryKey: ["cg", "drive-order-verify", order, sessionId],
    enabled: Boolean(order && sessionId),
    retry: false,
    queryFn: () => {
      if (!order || !sessionId) throw new Error("This confirmation link is incomplete.");
      return verify({ data: { orderId: order, sessionId } });
    },
  });

  return (
    <CGPageShell width="max-w-3xl" eyebrow="Quarterly Program Pantry Drive" title="Your Pantry Drive order">
      {!order || !sessionId ? (
        <CGNotice tone="error">This confirmation link is incomplete. Open “My Pantry Drive orders” from your account instead.</CGNotice>
      ) : result.isPending ? (
        <p className="text-sm text-muted-foreground">Confirming your payment with Stripe…</p>
      ) : result.isError ? (
        <div className="space-y-4">
          <CGNotice tone="error">{result.error instanceof Error ? result.error.message : "We couldn't confirm your payment. Please try again."}</CGNotice>
          <Link to="/center-grove/pantry-drive/cart" className="text-sm font-semibold underline">Return to my Pantry Drive cart</Link>
        </div>
      ) : !result.data ? (
        <CGCard title="Order not found">
          <p className="text-sm text-muted-foreground">We couldn't find this order in your account.</p>
          <Link to="/center-grove/account" className="mt-4 inline-block text-sm font-semibold underline">Go to my account</Link>
        </CGCard>
      ) : (
        <CGDriveOrderDetails order={result.data} confirmation />
      )}
    </CGPageShell>
  );
}
