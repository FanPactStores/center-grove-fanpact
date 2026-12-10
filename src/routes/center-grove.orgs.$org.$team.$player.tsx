import { createFileRoute, redirect } from "@tanstack/react-router";

// Center Grove no longer publishes individual player pages.
// Old player links land on the team page instead.
export const Route = createFileRoute("/center-grove/orgs/$org/$team/$player")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/center-grove/orgs/$org/$team",
      params: { org: params.org, team: params.team },
      statusCode: 301,
    });
  },
});
