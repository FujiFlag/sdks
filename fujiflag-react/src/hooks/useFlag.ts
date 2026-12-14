import { useFlagEvaluation } from "./useFlagEvaluation";
import type { FlagResult } from "../types";
import type { FlagValue } from "@fujiflag/js";

/**
 * Hook to fetch a single feature flag by key
 *
 * @param key - The flag key to fetch
 * @returns Object containing the flag value, loading state, and error
 *
 * @example
 * ```tsx
 * const { value, loading, error } = useFlag('my-feature-flag');
 *
 * if (loading) return <div>Loading...</div>;
 * if (error) return <div>Error: {error.message}</div>;
 *
 * return <div>Flag is {value ? 'enabled' : 'disabled'}</div>;
 * ```
 */
export function useFlag<T extends FlagValue = FlagValue>(
  key: string,
  fallback: T | null = null
): FlagResult<T> {
  const { value, loading, error } = useFlagEvaluation<T>(key, fallback);
  return { value, loading, error };
}
