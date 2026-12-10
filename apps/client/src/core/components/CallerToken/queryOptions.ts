/** For a query that returns the Caller token. The app defaults keep a query 5 minutes and do not refetch on mount. */
export const CALLER_TOKEN_QUERY_OPTIONS = {
  staleTime: 0,
  gcTime: 0,
  refetchOnMount: "always",
} as const;
