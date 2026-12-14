import type { EvaluationDetail, FlagValue } from "@fujiflag/js";

export type {
  ConfigVal,
  EvaluationContext,
  EvaluationContextValue,
  EvaluationDetail,
  EvaluationReason,
  EvaluationResponse,
  Flag,
  FlagEvaluation,
  FlagSchema,
  FlagValue,
  FujiFlagConfig,
  DeliveredSurvey,
  PublicSurvey,
  PublicSurveyQuestion,
  SurveyAppearance,
  SurveyDelivery,
  SurveyDisplayMode,
  SurveyEvaluationReason,
  SurveyResponseAnswer,
  SurveyResponseSubmission,
} from "@fujiflag/js";
export type { SurveyDeliveriesResult } from "./hooks/useSurveyDeliveries";

/**
 * Flag result for a single flag
 */
export interface FlagResult<T extends FlagValue = FlagValue> {
  value: T | null;
  loading: boolean;
  error: Error | null;
}

/**
 * Result for a single flag value together with evaluation metadata.
 */
export interface FlagEvaluationResult<
  T extends FlagValue = FlagValue,
> extends FlagResult<T> {
  detail: EvaluationDetail<T> | null;
}

/**
 * Flags result for all flags
 */
export interface FlagsResult {
  flags: Record<string, FlagValue>;
  loading: boolean;
  error: Error | null;
}
