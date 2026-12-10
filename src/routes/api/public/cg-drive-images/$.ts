import { createFileRoute } from "@tanstack/react-router";

const PATH = /^[A-Za-z0-9._-]{1,40}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/**
 * Serves Pantry Drive product photos that an admin uploaded. Product photos
 * are not private; this only ever reads the product-image bucket, by an exact
 * path, and returns nothing else.
 */
export const Route = createFileRoute("/api/public/cg-drive-images/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const path = params._splat ?? "";
        const ext = PATH.exec(path)?.[1];
        if (!ext) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.storage.from("cg-drive-images").download(path);
        if (error || !data) return new Response("Not found", { status: 404 });
        return new Response(await data.arrayBuffer(), {
          headers: {
            "content-type": TYPES[ext] ?? "application/octet-stream",
            "cache-control": "public, max-age=31536000, immutable",
            "x-content-type-options": "nosniff",
          },
        });
      },
    },
  },
});
