import { useEffect, useRef } from "react";
import type { WebSurveyRuntime } from "@fujiflag/js";
import { useFujiFlagContext } from "./provider";

export function FujiFlagSurveyHost({ surveyId }: { surveyId: string }) {
  const { client, initialized, evaluationContextVersion } = useFujiFlagContext();
  const targetRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<WebSurveyRuntime | null>(null);
  const mountedRef = useRef(false);
  const latestContextVersion = useRef(evaluationContextVersion);
  latestContextVersion.current = evaluationContextVersion;

  useEffect(() => {
    if (!initialized || !client) return;
    const runtime = client.createSurveyRuntime();
    runtimeRef.current = runtime;
    mountedRef.current = false;
    return () => {
      runtime.destroy();
      if (runtimeRef.current === runtime) runtimeRef.current = null;
      mountedRef.current = false;
    };
  }, [client, initialized, surveyId]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime || !targetRef.current) return;
    let active = true;
    runtime
      .loadSurveys()
      .then(() => {
        if (
          active &&
          latestContextVersion.current === evaluationContextVersion &&
          !mountedRef.current &&
          targetRef.current
        ) {
          runtime.mountSurvey(surveyId, targetRef.current);
          mountedRef.current = true;
        }
      })
      .catch(() => {
        // Consumers can use useSurveyDeliveries for application-specific errors.
      });
    return () => {
      active = false;
    };
  }, [client, evaluationContextVersion, initialized, surveyId]);

  return <div ref={targetRef} data-fujiflag-survey={surveyId} />;
}
