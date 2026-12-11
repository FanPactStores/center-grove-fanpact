import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CGCard, CGNotice, CGPageShell } from "@/components/fanpact/CGAccountUI";
import { CGDriveOrderDetails } from "@/components/fanpact/CGDriveOrderDetails";
import { cgGetDriveOrder } from "@/lib/cg-drive-order.functions";

export const Route = createFileRoute("/center-grove/_authed/pantry-drive/orders/$orderId")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Pantry Drive order details — Center Grove × FanPact" },
      { name: "description", content: "Your saved Center Grove Pantry Drive order and pickup status." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Pantry Drive order details — Center Grove × FanPact" },
      { property: "og:description", content: "Your saved Center Grove Pantry Drive order and pickup status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DriveOrderPage,
});

function DriveOrderPage() {
  const { orderId } = Route.useParams();
  const getOrder = useServerFn(cgGetDriveOrder);
  const result = useQuery({
    queryKey: ["cg", "drive-order", orderId],
    queryFn: () => getOrder({ data: { orderId } }),
  });
  return (
    <CGPageShell width="max-w-3xl" eyebrow="Quarterly Program Pantry Drive" title="Pantry Drive order">
      {result.isPending ? <p className="text-sm text-muted-foreground">Loading your order…</p> : null}
      {result.isError ? <CGNotice tone="error">We couldn't load this order. Please try again.</CGNotice> : null}
      {result.data === null ? (
        <CGCard title="Order not found">
          <p className="text-sm text-muted-foreground">This order isn't in your account.</p>
          <Link to="/center-grove/account" className="mt-4 inline-block text-sm font-semibold underline">Back to my account</Link>
        </CGCard>
      ) : null}
      {result.data ? <CGDriveOrderDetails order={result.data} /> : null}
    </CGPageShell>
  );
}
