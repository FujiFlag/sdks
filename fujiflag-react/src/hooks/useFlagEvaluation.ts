import { useEffect, useState } from "react";
import { useFujiFlagContext } from "../provider";
import type { FlagEvaluationResult } from "../types";
import type { EvaluationDetail, FlagValue } from "@fujiflag/js";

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
  const [value, setValue] = useState<T | null>(null);
  const [detail, setDetail] = useState<EvaluationDetail<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!initialized) return;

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
        const evaluation = await client.getFlagEvaluation<T>(key, fallback);
        if (!cancelled) {
          setValue(evaluation.value);
          setDetail(evaluation.detail);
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
      setValue(
        Object.prototype.hasOwnProperty.call(response.flags, key)
          ? (response.flags[key] as T)
          : fallback,
      );
      setDetail(
        (response.details[key] as EvaluationDetail<T> | undefined) ?? null,
      );
      setError(null);
      setLoading(false);
    });
    return () => {
      unsubscribe();
      cancelled = true;
    };
  }, [
    client,
    key,
    fallback,
    initialized,
    contextError,
    evaluationContextVersion,
  ]);

  return { value, detail, loading, error };
}
