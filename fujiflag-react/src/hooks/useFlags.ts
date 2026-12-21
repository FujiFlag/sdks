import { useEffect, useState } from "react";
import { useFujiFlagContext } from "../provider";
import type { FlagsResult } from "../types";
import type { FlagValue } from "@fujiflag/js";

/**
 * Hook to fetch all feature flags for the current environment
 *
 * @returns Object containing all flags as a map, loading state, and error
 *
 * @example
 * ```tsx
 * const { flags, loading, error } = useFlags();
 *
 * if (loading) return <div>Loading...</div>;
 * if (error) return <div>Error: {error.message}</div>;
 *
 * return <div>My flag: {flags['my-feature-flag'] ? 'enabled' : 'disabled'}</div>;
 * ```
 */
export function useFlags(): FlagsResult {
  const {
    client,
    initialized,
    error: contextError,
    evaluationContextVersion,
  } = useFujiFlagContext();
  const [flags, setFlags] = useState<Record<string, FlagValue>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!initialized) {
      return;
    }

    setFlags({});
    if (contextError) {
      setError(contextError);
      setLoading(false);
      return;
    }

    if (!client) {
      setError(new Error("FujiFlag client not initialized"));
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function fetchFlags() {
      if (!client) return; // Type guard
      try {
        setLoading(true);
        setError(null);
        const flagValues = await client.getFlagValues();
        if (!cancelled) {
          setFlags(flagValues);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err : new Error("Failed to fetch flags")
          );
          setLoading(false);
        }
      }
    }

    fetchFlags();

    const unsubscribe = client.onRefresh((response) => {
      setFlags(response.flags);
      setError(null);
      setLoading(false);
    });
    return () => {
      unsubscribe();
      cancelled = true;
    };
  }, [client, initialized, contextError, evaluationContextVersion]);

  return { flags, loading, error };
}
