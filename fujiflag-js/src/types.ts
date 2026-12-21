/**
 * Configuration value from the API
 */
export interface ConfigVal {
  id: number;
  value: string;
  config_id: number;
  environment_id: number;
  created_at: string;
  updated_at: string;
}

/**
 * Feature flag from the API
 */
export interface Flag {
  id: number;
  name: string;
  key: string;
  description: string;
  type: "boolean" | "string" | "number" | "json";
  project_id: number;
  config_vals: ConfigVal[];
  created_at: string;
  updated_at: string;
}

/**
 * Client configuration
 */
export interface FujiFlagConfig {
  apiKey: string;
  /** Opt in to assignment-based outcome measurement. Default false. */
  eventTracking?: boolean;
  baseURL?: string;
  /** Per attempt, including response body, in milliseconds. Default 10000. */
  requestTimeout?: number;
  /** Additional attempts for transient read failures, 0–5. Default 2. */
  maxRetries?: number;
  cacheTTL?: number; // Time to live in milliseconds, default: 5 minutes
  refreshInterval?: number; // Polling interval in milliseconds, default: disabled
  context?: EvaluationContext;
}

export interface SurveyAppearance {
  accent_color: string;
  background_color: string;
  font_family: "sans" | "serif" | "mono";
  button_shape: "rounded" | "square" | "pill";
  company_name?: string;
  company_logo_url?: string;
  presentation_mode?: "all" | "single" | "paged";
  questions_per_page?: number;
  show_branding?: boolean;
  text_size?: "small" | "standard" | "large";
  full_width_mobile?: boolean;
}

export type SurveyDisplayMode = "link" | "inline" | "modal" | "popover";

export type SurveyPageTarget =
  | { type: "all" }
  | { type: "specific"; match: "exact" | "starts_with" | "regex"; url: string };

export interface SurveyTrigger {
  type: "manual" | "page_load";
  delay_seconds?: number;
  page?: SurveyPageTarget;
  position?: "bottom_right" | "bottom_left";
}

export interface PublicSurveyQuestion {
  id: string;
  type: string;
  title: string;
  description?: string;
  placeholder?: string;
  required: boolean;
  settings: Record<string, unknown>;
}

/** Stable, anonymous renderer contract returned by public survey endpoints. */
export interface PublicSurvey {
  /** Public API schema version; unrelated to publication_version. */
  version: 2;
  /** Opaque identifier for the immutable publication that was rendered. */
  publication_id: string;
  /** Monotonic survey-content version. */
  publication_version: number;
  survey: { id: string; title: string; description: string };
  appearance: SurveyAppearance;
  questions: PublicSurveyQuestion[];
}

/** NPS ratings with an optional explanation; numeric-only ratings remain valid. */
export interface NPSAnswer {
  score: number;
  followUp?: string;
}

export interface SurveyResponseAnswer {
  question_id: string;
  value: unknown;
}

export interface SurveyResponseSubmission {
  publication_id: string;
  answers: SurveyResponseAnswer[];
  /** Optional, client-reported distribution method; not a respondent identity. */
  share_source?: SurveyShareSource;
}

export type SurveyShareSource = "link" | "qr" | "email" | "embed" | "sdk";

export interface SurveyDelivery {
  environment_id: number;
  display_mode: SurveyDisplayMode;
  trigger: SurveyTrigger;
  priority: number;
}

export type SurveyEvaluationReason =
  | "ALL_USERS"
  | "TARGET_MATCH"
  | "PERCENTAGE_MATCH";

export interface DeliveredSurvey {
  delivery: SurveyDelivery;
  survey: PublicSurvey;
  reason: SurveyEvaluationReason;
}

/**
 * A value accepted by the remote evaluation context.
 */
export type EvaluationContextValue = boolean | string | number;

/**
 * Per-request attributes used for remote flag evaluation.
 */
export interface EvaluationContext {
  targetingKey?: string;
  [attribute: string]: EvaluationContextValue | undefined;
}

/**
 * Parsed flag value based on type
 */
export type FlagValue =
  | boolean
  | string
  | number
  | Record<string, unknown>
  | null;

/**
 * Why the backend returned a flag value.
 */
export type EvaluationReason =
  | "TARGET_MATCH"
  | "ROLLOUT"
  | "FALLBACK"
  | "SPLIT";

/**
 * Evaluation metadata for one flag. Experiment fields are present only when
 * the subject was assigned to a running experiment.
 */
export interface EvaluationDetail<T extends FlagValue = FlagValue> {
  value: T;
  reason: EvaluationReason;
  variant?: string;
  experimentKey?: string;
  experimentVersion?: number;
  eventAttribution?: EventAttribution;
}

/**
 * A single evaluated value and its optional server-provided metadata.
 */
export interface FlagEvaluation<T extends FlagValue = FlagValue> {
  value: T | null;
  detail: EvaluationDetail<T> | null;
}

/**
 * Bulk remote evaluation response.
 */
export interface EvaluationResponse {
  flags: Record<string, FlagValue>;
  details: Record<string, EvaluationDetail>;
}

/**
 * User-defined flag schema for type safety
 */
export interface FlagSchema {
  [key: string]: "boolean" | "string" | "number" | "json";
}

/** Opaque server receipt. Never construct or persist these yourself. */
export interface EventAttribution {
  token: string;
  events: string[];
}
export interface TrackOptions {
  /** Explicit response from a one-off evaluateDetailed call (including SSR). */
  evaluation?: EvaluationResponse;
}
export interface TrackResult {
  /** Number of experiment assignments accepted, not distinct physical actions. */
  accepted: number;
  submitted: number;
}
