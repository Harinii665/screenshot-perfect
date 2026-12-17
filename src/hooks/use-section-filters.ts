import { getRouteApi } from "@tanstack/react-router";

const route = getRouteApi("/app/$workspace/$section");

/** Search text and status filter for section screens, kept in the URL. */
export function useSectionFilters() {
  const { q, status } = route.useSearch();
  const navigate = route.useNavigate();
  return {
    q: q ?? "",
    status: status ?? "all",
    setQ: (value: string) =>
      void navigate({ to: ".", search: (prev) => ({ ...prev, q: value || undefined }), replace: true }),
    setStatus: (value: string) =>
      void navigate({
        to: ".",
        search: (prev) => ({ ...prev, status: value === "all" ? undefined : value }),
        replace: true,
      }),
  };
}
