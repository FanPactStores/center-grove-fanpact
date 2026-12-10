# Project rules

## Center Grove accounts
- Center Grove-only behavior lives in `CG`-prefixed components (`src/components/fanpact/CG*.tsx`) or behind an explicit `store.id === "center-grove"` check; never change other stores' shared components or data for it. Why: the other storefronts must stay untouched.
- Signed-in Center Grove pages sit under the pathless gate `src/routes/center-grove._authed.tsx` (`ssr: false`, redirects to `/center-grove/sign-in`), not `src/routes/_authenticated/`. Why: they must render inside the Center Grove storefront layout.
- Auth state for Center Grove comes from `src/lib/cg-auth.ts` (one subscriber, wired in `CGStoreHeader`); do not add an auth listener to `__root.tsx`. Why: the root layout is shared by every store.
- `cg_lookup_roster` is never read outside `src/lib/cg-account.server.ts`, and server functions return only the match outcome, never roster rows. Why: roster names must not reach a browser.
- Child rows (`cg_children`, `cg_team_changes`) are written only by server functions in `src/lib/cg-account.functions.ts`; the browser reads them through RLS. Why: status (verified/pending/rejected) must not be client-settable.
- Roster matching rules live in `matchRoster` (`src/lib/cg-account-shared.ts`) and are covered by `src/test/cg-roster-match.test.ts`; run `bunx vitest run` after changing them.
- New tables get broad default privileges for `anon` and `authenticated`: every migration that creates a table must `REVOKE ALL ... FROM anon, authenticated` and then grant only what its policies need. Why: column-level grants (e.g. hiding `stripe_account_id`) are otherwise ineffective.
- In a route file, `errorComponent` and `notFoundComponent` must be separate named functions that are referenced nowhere else. Why: code splitting fails with "Export 'SplitErrorComponent' is not defined".
- The add-a-child steps (`checkChild`, `confirmChild`) live in `src/lib/cg-add-child.ts` and take the database as a store argument; step failures return `{ outcome: "error", step }` instead of throwing. Covered by `src/test/cg-add-child.test.ts`. Why: each step's failure must be nameable in logs and the flow testable without a database.
- The Center Grove admin check in the browser goes through `cgMyAdminRoleQuery(userId)` (`src/lib/cg-admin-role.ts`: keyed per user, never cached, errors throw); do not fold it into `cgMeQuery` or read `has_role` ad hoc. Covered by `src/test/cg-admin-role.test.ts`. Why: a cached or failed check must never read as "not admin".
