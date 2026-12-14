import { useEffect, useRef } from "react";
import { useFujiFlagContext } from "./provider";

/** Install once beneath FujiFlagProvider to enable dashboard-controlled overlays. */
export function FujiFlagSurveyAutoDisplay({
  onError,
}: {
  onError?: (error: Error) => void;
}) {
  const errorHandler = useRef(onError);
  errorHandler.current = onError;
  const { client, initialized } = useFujiFlagContext();
  useEffect(() => {
    if (!client || !initialized) return;
    const runtime = client.createSurveyRuntime();
    void runtime
      .loadSurveys({
        autoDisplay: true,
        onError: (error) => errorHandler.current?.(error),
      })
      .catch((error: unknown) =>
        errorHandler.current?.(
          error instanceof Error ? error : new Error("Could not load surveys"),
        ),
      );
    return () => runtime.destroy();
  }, [client, initialized]);
  return null;
}
