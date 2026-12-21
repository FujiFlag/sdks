import { useEffect, useState } from "react";
import { useFujiFlagContext } from "../provider";
import type { FlagEvaluationResult } from "../types";
import type {
  EvaluationDetail,
  EvaluationResponse,
  FlagValue,
} from "@fujiflag/js";

/**
 * Fetch a flag value together with its targeting or experiment metadata.
 */
export function useFlagEvaluation<T extends FlagValue = FlagValue>(
  key: string,
  fallback: T | null = null,
): FlagEvaluationResult<T> {
  const {
    client,
    initialized,
    error: contextError,
    evaluationContextVersion,
  } = useFujiFlagContext();
  const [response, setResponse] = useState<EvaluationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!initialized) return;

    setResponse(null);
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

    async function fetchFlagEvaluation() {
      if (!client) return;
      try {
        setLoading(true);
        setError(null);
        const evaluation = await client.getEvaluation();
        if (!cancelled) {
          setResponse(evaluation);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err : new Error("Failed to evaluate flag"),
          );
          setLoading(false);
        }
      }
    }

    fetchFlagEvaluation();

    const unsubscribe = client.onRefresh((response) => {
      setResponse(response);
      setError(null);
      setLoading(false);
    });
    return () => {
      unsubscribe();
      cancelled = true;
    };
  }, [client, key, initialized, contextError, evaluationContextVersion]);

  // Derive the fallback during render so inline object literals never retrigger a fetch.
  if (!response) return { value: null, detail: null, loading, error };
  const hasValue = Object.prototype.hasOwnProperty.call(response.flags, key);
  return {
    value: hasValue ? (response.flags[key] as T | null) : fallback,
    detail:
      hasValue && Object.prototype.hasOwnProperty.call(response.details, key)
        ? (response.details[key] as EvaluationDetail<T>)
        : null,
    loading,
    error,
  };
}
