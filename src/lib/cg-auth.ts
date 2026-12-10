import { useSyncExternalStore } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Center Grove session state. One auth subscriber for the whole storefront;
 * components read it with useCGSession().
 */
type Snapshot = { ready: boolean; session: Session | null };

const SERVER_SNAPSHOT: Snapshot = { ready: false, session: null };
let snapshot: Snapshot = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();
const eventListeners = new Set<(event: AuthChangeEvent) => void>();
let started = false;

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  supabase.auth.onAuthStateChange((event, session) => {
    snapshot = { ready: true, session };
    for (const l of listeners) l();
    for (const l of eventListeners) l(event);
  });
}

function subscribe(cb: () => void) {
  start();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useCGSession(): Snapshot {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => SERVER_SNAPSHOT,
  );
}

export function onCGAuthEvent(cb: (event: AuthChangeEvent) => void) {
  start();
  eventListeners.add(cb);
  return () => {
    eventListeners.delete(cb);
  };
}

/** Sign out without leaking cached account data or refetching against a cleared session. */
export async function cgSignOut(queryClient: QueryClient) {
  await queryClient.cancelQueries();
  queryClient.clear();
  await supabase.auth.signOut();
}
