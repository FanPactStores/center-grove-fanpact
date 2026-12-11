import { queryOptions } from "@tanstack/react-query";
import { cgEssentialsPhotos } from "./cg-essentials.functions";

export const cgEssentialsPhotosQuery = queryOptions({
  queryKey: ["cg", "essentials-photos"],
  queryFn: () => cgEssentialsPhotos(),
  staleTime: 0,
  refetchOnMount: "always",
});