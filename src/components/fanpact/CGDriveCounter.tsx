import { useQuery } from "@tanstack/react-query";
import { HeartHandshake } from "lucide-react";
import { cgDriveCounter } from "@/lib/cg-drive-counter.functions";

export const cgDriveCounterKey = ["cg", "drive-counter"] as const;

/**
 * "$612.40 raised for Center Grove youth and their programs this drive - 14 families".
 * The line is worked out on the server and read again every time a page loads.
 */
export function CGDriveCounter({ tone }: { tone: "dark" | "light" }) {
  const { data } = useQuery({
    queryKey: cgDriveCounterKey,
    queryFn: async () => {
      try {
        return await cgDriveCounter();
      } catch {
        return null;
      }
    },
    staleTime: 0,
    refetchOnMount: "always",
  });
  if (!data) return null;
  const dark = tone === "dark";
  return (
    <p
      className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold sm:text-base ${
        dark ? "border-white/20 bg-white/10 text-white" : "border-border bg-card text-foreground"
      }`}
      data-testid="cg-drive-counter"
      data-kind={data.kind}
    >
      <HeartHandshake className="mt-0.5 h-5 w-5 shrink-0" style={{ color: dark ? "#fff" : "var(--brand-accent)" }} aria-hidden />
      <span className="min-w-0">{data.text}</span>
    </p>
  );
}
