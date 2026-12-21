import { useEffect, useState } from "react";
import type { DeliveredSurvey } from "@fujiflag/js";
import { useFujiFlagContext } from "../provider";

export interface SurveyDeliveriesResult {
  surveys: DeliveredSurvey[];
  loading: boolean;
  error: Error | null;
}

/** Fetch SDK-deliverable surveys for the provider's current environment. */
export function useSurveyDeliveries(): SurveyDeliveriesResult {
  const { client, initialized, error: clientError, evaluationContextVersion } = useFujiFlagContext();
  const [surveys, setSurveys] = useState<DeliveredSurvey[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let active = true;
    if (!initialized) return () => { active = false; };
    setSurveys([]);
    setError(null);
    if (!client) {
      setLoading(false);
      setError(clientError || new Error("FujiFlag client not initialized"));
      return () => { active = false; };
    }
    setLoading(true);
    client
      .getSurveyDeliveries()
      .then((next) => {
        if (active) {
          setSurveys(next);
          setError(null);
        }
      })
      .catch((nextError) => {
        if (active) setError(nextError instanceof Error ? nextError : new Error("Failed to load surveys"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [client, initialized, clientError, evaluationContextVersion]);

  return { surveys, loading, error };
}
