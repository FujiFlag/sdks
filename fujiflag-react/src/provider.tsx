import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  createFujiFlagClient,
  type EvaluationContext,
  type FujiFlagClient,
  type FujiFlagConfig,
} from "@fujiflag/js";
import type { ReactNode } from "react";

function copyEvaluationContext(context: EvaluationContext): EvaluationContext {
  const copy: EvaluationContext = {};
  for (const [attribute, value] of Object.entries(context)) {
    if (value !== undefined) {
      copy[attribute] = value;
    }
  }
  return copy;
}

function evaluationContextKey(context: EvaluationContext): string {
  return JSON.stringify(
    Object.entries(context)
      .filter((entry) => entry[1] !== undefined)
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

export interface FujiFlagContextValue {
  client: FujiFlagClient | null;
  initialized: boolean;
  error: Error | null;
  evaluationContext: EvaluationContext;
  evaluationContextVersion: number;
  setEvaluationContext: (context: EvaluationContext) => void;
  updateEvaluationContext: (attributes: EvaluationContext) => void;
}

const FujiFlagContext = createContext<FujiFlagContextValue | null>(null);

export interface FujiFlagProviderProps {
  config: FujiFlagConfig;
  children: ReactNode;
}

/**
 * Provider component that initializes the FujiFlag client and makes it available to child components
 */
export function FujiFlagProvider({ config, children }: FujiFlagProviderProps) {
  const initialContext = copyEvaluationContext(config.context || {});
  const [client, setClient] = useState<FujiFlagClient | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [evaluationContext, setEvaluationContextState] =
    useState<EvaluationContext>(initialContext);
  const [evaluationContextVersion, setEvaluationContextVersion] = useState(0);
  const evaluationContextRef = useRef(initialContext);
  const configuredContextKey = evaluationContextKey(config.context || {});
  const previousConfiguredContextKey = useRef(configuredContextKey);

  useEffect(() => {
    if (previousConfiguredContextKey.current === configuredContextKey) {
      return;
    }

    previousConfiguredContextKey.current = configuredContextKey;
    const nextContext = copyEvaluationContext(config.context || {});
    evaluationContextRef.current = nextContext;
    client?.setEvaluationContext(nextContext);
    setEvaluationContextState(nextContext);
    setEvaluationContextVersion((version) => version + 1);
  }, [client, configuredContextKey, config.context]);

  useEffect(() => {
    try {
      const fujiFlagClient = createFujiFlagClient({
        ...config,
        context: evaluationContextRef.current,
      });
      setClient(fujiFlagClient);
      setInitialized(true);
      setError(null);

      // Cleanup on unmount
      return () => {
        fujiFlagClient.stopPolling();
      };
    } catch (err) {
      setClient(null);
      setError(
        err instanceof Error
          ? err
          : new Error("Failed to initialize FujiFlag client"),
      );
      setInitialized(true);
    }
  }, [
    config.apiKey,
    config.baseURL,
    config.cacheTTL,
    config.refreshInterval,
    config.requestTimeout,
    config.maxRetries,
    config.eventTracking,
  ]);

  const setEvaluationContext = useCallback(
    (context: EvaluationContext) => {
      const nextContext = copyEvaluationContext(context);
      evaluationContextRef.current = nextContext;
      client?.setEvaluationContext(nextContext);
      setEvaluationContextState(nextContext);
      setEvaluationContextVersion((version) => version + 1);
    },
    [client],
  );

  const updateEvaluationContext = useCallback(
    (attributes: EvaluationContext) => {
      setEvaluationContext({
        ...evaluationContextRef.current,
        ...attributes,
      });
    },
    [setEvaluationContext],
  );

  return (
    <FujiFlagContext.Provider
      value={{
        client,
        initialized,
        error,
        evaluationContext,
        evaluationContextVersion,
        setEvaluationContext,
        updateEvaluationContext,
      }}
    >
      {children}
    </FujiFlagContext.Provider>
  );
}

/**
 * Hook to access the FujiFlag context
 */
export function useFujiFlagContext() {
  const context = useContext(FujiFlagContext);
  if (!context) {
    throw new Error(
      "useFujiFlagContext must be used within a FujiFlagProvider",
    );
  }
  return context;
}
