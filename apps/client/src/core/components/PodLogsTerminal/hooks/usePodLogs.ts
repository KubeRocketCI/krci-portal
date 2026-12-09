import { useTRPCClient } from "@/core/providers/trpc";
import { useQuery } from "@tanstack/react-query";
import { useState, useEffect, useRef, useCallback } from "react";

interface UsePodLogsParams {
  clusterName: string;
  namespace: string;
  podName: string;
  container?: string;
  follow?: boolean;
  tailLines?: number;
  timestamps?: boolean;
  previous?: boolean;
  enabled?: boolean;
  /** Called with new log lines during streaming (follow=true). Bypasses state accumulation. */
  onStreamLines?: (lines: string[]) => void;
  /**
   * Called before every subscription start: first start, retry, and effect reconnect (hidden `<Activity>` shown again).
   * Each subscription replays the last `tailLines` lines; drop lines received from the previous one.
   */
  onStreamStart?: () => void;
}

interface UsePodLogsResult {
  /** Full log content (only populated when follow=false). */
  logs: string;
  isLoading: boolean;
  error: Error | null;
  /** A new subscription starts after `error`. */
  retrying: boolean;
}

/** How often (ms) buffered subscription chunks are flushed. */
export const FLUSH_INTERVAL_MS = 500;

/** The K8s log API answers 400 while a container starts and 404 before the pod exists. */
function isContainerNotReadyError(error: unknown): boolean {
  const data = (error as { data?: { httpStatus?: unknown; source?: unknown } } | null)?.data;
  return data?.source === "k8s" && (data.httpStatus === 400 || data.httpStatus === 404);
}

export const usePodLogs = ({
  clusterName,
  namespace,
  podName,
  container,
  follow = false,
  tailLines = 100,
  timestamps = false,
  previous = false,
  enabled = true,
  onStreamLines,
  onStreamStart,
}: UsePodLogsParams): UsePodLogsResult => {
  const trpc = useTRPCClient();
  const [subscriptionError, setSubscriptionError] = useState<Error | null>(null);
  const [isSubscriptionLoading, setIsSubscriptionLoading] = useState(false);
  const [subscriptionRetrying, setSubscriptionRetrying] = useState(false);
  const subscriptionRef = useRef<{ unsubscribe: () => void } | null>(null);

  // Stable ref for the streaming callback to avoid re-subscribing when it changes.
  const onStreamLinesRef = useRef(onStreamLines);
  useEffect(() => {
    onStreamLinesRef.current = onStreamLines;
  }, [onStreamLines]);

  const onStreamStartRef = useRef(onStreamStart);
  useEffect(() => {
    onStreamStartRef.current = onStreamStart;
  }, [onStreamStart]);

  // Buffer for throttling subscription chunks.
  const bufferRef = useRef<string[]>([]);
  const flushTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const flushBuffer = useCallback(() => {
    if (bufferRef.current.length === 0) return;
    const chunk = bufferRef.current.join("");
    bufferRef.current = [];

    // Split into lines, keeping partial last line for next flush
    const lines = chunk.split("\n");
    // If chunk ends with \n, last element is empty string — drop it.
    // If chunk doesn't end with \n, last element is a partial line — keep it in buffer.
    if (lines.length > 0 && lines[lines.length - 1] === "") {
      lines.pop();
    } else if (lines.length >= 1) {
      // Last element is a partial line — put it back in the buffer
      bufferRef.current.push(lines.pop()!);
    }

    if (lines.length > 0) {
      onStreamLinesRef.current?.(lines);
    }
  }, []);

  const subscriptionEnabled = follow && enabled && !!podName && !!container;

  // Query for initial logs (non-follow mode only)
  const {
    data: queryData,
    isLoading: queryLoading,
    error: queryError,
  } = useQuery({
    queryKey: ["pod-logs-query", namespace, podName, container, clusterName, tailLines, timestamps, previous],
    queryFn: () =>
      trpc.k8s.podLogs.query({
        clusterName,
        namespace,
        podName,
        container,
        follow: false,
        tailLines,
        timestamps,
        previous,
      }),
    enabled: !follow && enabled && !!podName && !!container,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: (failureCount, error) => {
      if (isContainerNotReadyError(error) && failureCount < 10) {
        return true;
      }
      return failureCount < 3;
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 5000),
  });

  // Subscription for follow mode with retry logic
  useEffect(() => {
    if (!subscriptionEnabled) {
      if (flushTimerRef.current) {
        clearInterval(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      bufferRef.current = [];
      if (subscriptionRef.current) {
        subscriptionRef.current.unsubscribe();
        subscriptionRef.current = null;
      }
      return;
    }

    let retryCount = 0;
    const maxRetries = 10;
    let retryTimer: ReturnType<typeof setTimeout>;

    // Start periodic flush timer
    flushTimerRef.current = setInterval(flushBuffer, FLUSH_INTERVAL_MS);

    let loadingCleared = false;

    const startSubscription = () => {
      loadingCleared = false;
      bufferRef.current = [];
      onStreamStartRef.current?.();
      setIsSubscriptionLoading(true);
      setSubscriptionError(null);
      setSubscriptionRetrying(false);

      try {
        subscriptionRef.current = trpc.k8s.watchPodLogs.subscribe(
          {
            clusterName,
            namespace,
            podName,
            container,
            follow: true,
            tailLines,
            timestamps,
            previous,
          },
          {
            onData: (data: { type: string; logs?: string }) => {
              if (!loadingCleared) {
                loadingCleared = true;
                setIsSubscriptionLoading(false);
              }
              retryCount = 0;
              if (data.type === "data" && data.logs) {
                bufferRef.current.push(data.logs);
              } else if (data.type === "end") {
                flushBuffer();
              }
            },
            onError: (error: unknown) => {
              setIsSubscriptionLoading(false);
              setSubscriptionError(error as Error);

              const willRetry = isContainerNotReadyError(error) && retryCount < maxRetries;
              setSubscriptionRetrying(willRetry);
              if (willRetry) {
                retryCount++;
                const delay = Math.min(1000 * Math.pow(2, retryCount - 1), 5000);
                retryTimer = setTimeout(() => {
                  if (subscriptionRef.current) {
                    subscriptionRef.current.unsubscribe();
                  }
                  startSubscription();
                }, delay);
              }
            },
          }
        );
      } catch (error) {
        setIsSubscriptionLoading(false);
        setSubscriptionError(error as Error);
        setSubscriptionRetrying(retryCount < maxRetries);

        if (retryCount < maxRetries) {
          retryCount++;
          const delay = Math.min(1000 * Math.pow(2, retryCount - 1), 5000);
          retryTimer = setTimeout(startSubscription, delay);
        }
      }
    };

    startSubscription();

    return () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
      if (flushTimerRef.current) {
        clearInterval(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      if (subscriptionRef.current) {
        subscriptionRef.current.unsubscribe();
        subscriptionRef.current = null;
      }
    };
  }, [
    subscriptionEnabled,
    clusterName,
    namespace,
    podName,
    container,
    tailLines,
    timestamps,
    previous,
    trpc,
    flushBuffer,
  ]);

  // Reset on parameter change
  useEffect(() => {
    setSubscriptionError(null);
  }, [namespace, podName, container, clusterName, timestamps, follow]);

  const logs = follow ? "" : queryData?.logs || "";
  const isLoading = follow ? isSubscriptionLoading : queryLoading;
  const error = follow ? subscriptionError : queryError;

  // A query error shows only after its retries end.
  const retrying = follow && subscriptionRetrying;

  return { logs, isLoading, error, retrying };
};
