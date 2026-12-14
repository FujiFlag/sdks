/**
 * @fujiflag/js
 *
 * Vanilla JavaScript library for feature flag access and optional experiment outcomes from FujiFlag
 * Works in browsers (script tag, ES modules) and Node.js
 */

import { createFujiFlagClient } from "./client";

// Main exports
export { createFujiFlagClient, FujiFlagClient, EventTrackingError } from "./client";
export { WebSurveyRuntime } from "./survey-runtime";
export { PublicSurveyRequestError } from "./survey-error";
export type { SurveyRuntimeOptions } from "./survey-runtime";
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
  SurveyShareSource,
} from "./types";

// Alias for cleaner API (especially for script tag usage)
export const createClient = createFujiFlagClient;
