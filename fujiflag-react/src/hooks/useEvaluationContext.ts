import { useFujiFlagContext } from "../provider";

/**
 * Access and update the context used for remote flag evaluation.
 */
export function useEvaluationContext() {
  const {
    evaluationContext,
    setEvaluationContext,
    updateEvaluationContext,
  } = useFujiFlagContext();

  return {
    context: evaluationContext,
    setEvaluationContext,
    updateEvaluationContext,
  };
}
