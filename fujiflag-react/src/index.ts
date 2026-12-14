/**
 * @fujiflag/react
 *
 * React TypeScript library for feature flag access and optional experiment outcomes from FujiFlag
 */

// Vanilla client exports
export {
  EventTrackingError,
  PublicSurveyRequestError,
  createClient,
  createFujiFlagClient,
  FujiFlagClient,
} from "@fujiflag/js";

// React exports
export { useFlag } from "./hooks/useFlag";
export { useFlagEvaluation } from "./hooks/useFlagEvaluation";
export { useFlags } from "./hooks/useFlags";
export { useFujiFlag } from "./hooks/useFujiFlag";
export { useEvaluationContext } from "./hooks/useEvaluationContext";
export { useSurveyDeliveries } from "./hooks/useSurveyDeliveries";
export { FujiFlagProvider, useFujiFlagContext } from "./provider";
export { FujiFlagSurveyAutoDisplay } from "./survey-auto-display";
export { FujiFlagSurveyHost } from "./survey-host";

// Shared client type exports
export type {
  EventAttribution,
  TrackOptions,
  TrackResult,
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
  NPSAnswer,
  SurveyAppearance,
  SurveyDelivery,
  SurveyDisplayMode,
  SurveyPageTarget,
  SurveyTrigger,
  SurveyEvaluationReason,
  SurveyResponseAnswer,
  SurveyResponseSubmission,
} from "@fujiflag/js";

// React type exports
export type {
  FlagEvaluationResult,
  FlagResult,
  FlagsResult,
  SurveyDeliveriesResult,
} from "./types";
