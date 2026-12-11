import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { getCGSchool } from "@/data/center-grove-schools";

// Short school links: /center-grove/cghs -> /center-grove/schools/cghs (one file for all 9 schools).
// Every named Center Grove page wins over this route; anything else here is "not found".
export const Route = createFileRoute("/center-grove/$schoolCode")({
  beforeLoad: ({ params }) => {
    const school = getCGSchool(params.schoolCode.trim().toLowerCase());
    if (!school) throw notFound();
    throw redirect({ to: "/center-grove/schools/$school", params: { school: school.slug }, statusCode: 301 });
  },
});
