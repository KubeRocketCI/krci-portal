import type { ReactNode } from "react";
import { useSearch } from "@tanstack/react-router";
import { FindingFilterProvider } from "../FindingFilter/provider";

/** The search of the URL, hidden: a play function reads what a write of the filter left in it. */
function UrlSearch() {
  const search = useSearch({ strict: false });
  return (
    <div hidden data-testid="url-search">
      {JSON.stringify(search)}
    </div>
  );
}

/** The filters of a page are the form of its provider; a story sets them through the URL it opens at. */
export function VulnerabilityFilter({ children }: { children: ReactNode }) {
  return (
    <FindingFilterProvider kind="vulnerabilities">
      {children}
      <UrlSearch />
    </FindingFilterProvider>
  );
}

export function SecretFilter({ children }: { children: ReactNode }) {
  return (
    <FindingFilterProvider kind="secrets">
      {children}
      <UrlSearch />
    </FindingFilterProvider>
  );
}

export function OverviewFilter({ children }: { children: ReactNode }) {
  return (
    <FindingFilterProvider kind="overview">
      {children}
      <UrlSearch />
    </FindingFilterProvider>
  );
}
