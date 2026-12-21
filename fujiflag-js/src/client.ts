import { HttpClient, integer } from "./http";
import Cache from "./cache";
import { PublicSurveyRequestError } from "./survey-error";
import type {
  EventAttribution,
  TrackOptions,
  TrackResult,
  EvaluationContext,
  EvaluationDetail,
  EvaluationResponse,
  Flag,
  FlagEvaluation,
  FlagValue,
  FujiFlagConfig,
  DeliveredSurvey,
  PublicSurvey,
  SurveyResponseAnswer,
} from "./types";
import { WebSurveyRuntime } from "./survey-runtime";

function copyEvaluationContext(context: EvaluationContext): EvaluationContext {
  if (!context || typeof context !== "object" || Array.isArray(context))
    throw new TypeError("context must be an object");
  const copy: EvaluationContext = Object.create(null);
  for (const [attribute, value] of Object.entries(context)) {
    if (value !== undefined) {
      if (
        (attribute === "targetingKey" && typeof value !== "string") ||
        !(
          typeof value === "string" ||
          typeof value === "boolean" ||
          Number.isFinite(value)
        )
      )
        throw new TypeError(
          "Invalid evaluation context attribute: " + attribute,
        );
      copy[attribute] = value;
    }
  }
  return copy;
}

export class EventTrackingError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly acceptedBeforeFailure = 0,
  ) {
    super(message);
    this.name = "EventTrackingError";
  }
}

export class FujiFlagClient {
  private eventTracking: boolean;
  private receipts = new Map<
    string,
    EventAttribution & { experimentVersion?: number }
  >();
  private apiKey: string;
  private http: HttpClient;
  private cache: Cache;
  private cacheTTL: number;
  private evaluationContext: EvaluationContext;
  private evaluationContextVersion = 0;
  private evaluationRequests = new Map<number, Promise<EvaluationResponse>>();
  private surveyContextListeners = new Set<() => void>();
  private surveyDeliveryRequests = new Map<
    number,
    Promise<DeliveredSurvey[]>
  >();
  private listeners = new Set<(evaluation: EvaluationResponse) => void>();
  private refreshTimer?: ReturnType<typeof setInterval>;

  constructor(config: FujiFlagConfig) {
    if (typeof config?.apiKey !== "string" || !config.apiKey.trim())
      throw new TypeError("apiKey must be a non-empty environment read key");
    if (
      config.eventTracking !== undefined &&
      typeof config.eventTracking !== "boolean"
    )
      throw new TypeError("eventTracking must be a boolean");
    if (config.refreshInterval !== undefined)
      integer("refreshInterval", config.refreshInterval);
    this.eventTracking = config.eventTracking === true;
    this.apiKey = config.apiKey.trim();
    this.http = new HttpClient(config);
    this.cacheTTL = integer(
      "cacheTTL",
      config.cacheTTL === undefined ? 300000 : config.cacheTTL,
    ); // 5 minutes default
    this.cache = new Cache();
    this.evaluationContext = copyEvaluationContext(
      config.context === undefined ? {} : config.context,
    );

    // Start polling if refreshInterval is set
    if (config.refreshInterval && config.refreshInterval > 0) {
      this.startPolling(config.refreshInterval);
    }
  }

  /**
   * Start polling for flag updates
   */
  private startPolling(interval: number): void {
    let busy = false;
    this.refreshTimer = setInterval(async () => {
      const version = this.evaluationContextVersion;
      if (busy || this.evaluationRequests.has(version)) return;
      busy = true;
      try {
        const result = await this.fetchEvaluation(true);
        if (this.refreshTimer && version === this.evaluationContextVersion) {
          this.cache.invalidate("flags:all");
          this.cache.invalidatePrefix("flag:");
          for (const listener of this.listeners) {
            try {
              listener(result);
            } catch (error) {
              console.error("FujiFlag refresh listener failed", error);
            }
          }
        }
      } catch {
        // Keep the last successful evaluation until the next refresh.
      } finally {
        busy = false;
      }
    }, interval);
  }

  onRefresh(listener: (evaluation: EvaluationResponse) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Stop polling
   */
  public stopPolling(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = undefined;
    }
  }

  /**
   * Make API request with error handling
   */
  private async request<T>(endpoint: string, init?: RequestInit): Promise<T> {
    return this.http.send(
      endpoint,
      {
        ...init,
        method: init?.method || "GET",
        headers: {
          "x-api-key": this.apiKey,
          "Content-Type": "application/json",
          ...init?.headers,
        },
      },
      async (response) => {
        if (!response.ok) {
          if (response.status === 404) {
            throw new Error("Flag not found");
          }
          if (response.status === 401 || response.status === 403) {
            throw new Error("Invalid API key");
          }
          throw new Error(`API request failed: ${response.statusText}`);
        }

        return response.json();
      },
    );
  }

  /** Request an anonymous public survey endpoint without exposing an API key. */
  private async publicRequest<T>(
    endpoint: string,
    init?: RequestInit,
  ): Promise<T> {
    return this.http.send(
      endpoint,
      {
        ...init,
        method: init?.method || "GET",
        headers: { "Content-Type": "application/json", ...init?.headers },
      },
      async (response) => {
        if (!response.ok) {
          const body = response.status === 400 || response.status === 410
            ? (await response.json().catch(() => null)) as { error?: unknown; message?: unknown } | null
            : null;
          throw new PublicSurveyRequestError(
            response.status,
            typeof body?.error === "string" ? body.error : undefined,
            response.status === 410 && typeof body?.message === "string" ? body.message : undefined,
          );
        }
        if (response.status === 204) return undefined as T;
        return response.json();
      },
    );
  }

  /** Evaluate surveys once without changing or populating configured context state. */
  async evaluateSurveyDeliveries(
    context: EvaluationContext = this.evaluationContext,
  ): Promise<DeliveredSurvey[]> {
    const response = await this.request<{ surveys?: DeliveredSurvey[] }>(
      "/api/survey-delivery",
      {
        method: "POST",
        body: JSON.stringify({ context: copyEvaluationContext(context) }),
      },
    );
    return response.surveys || [];
  }

  /** Fetch eligible published surveys for the configured evaluation context. */
  async getSurveyDeliveries(): Promise<DeliveredSurvey[]> {
    const contextVersion = this.evaluationContextVersion;
    const cacheKey = `survey-delivery:${contextVersion}`;
    const cached = this.cache.get<DeliveredSurvey[]>(cacheKey);
    if (cached) return cached;
    const pending = this.surveyDeliveryRequests.get(contextVersion);
    if (pending) return pending;
    const request = this.evaluateSurveyDeliveries(this.evaluationContext)
      .then((deliveries) => {
        if (contextVersion === this.evaluationContextVersion) {
          this.cache.set(cacheKey, deliveries, this.cacheTTL);
        }
        return deliveries;
      })
      .finally(() => this.surveyDeliveryRequests.delete(contextVersion));
    this.surveyDeliveryRequests.set(contextVersion, request);
    return request;
  }

  async getPublicSurvey(id: string): Promise<PublicSurvey> {
    return this.publicRequest<PublicSurvey>(
      `/api/public/surveys/${encodeURIComponent(id)}`,
    );
  }

  async submitPublicSurveyResponse(
    survey: PublicSurvey,
    answers: SurveyResponseAnswer[],
    options?: { shareSource?: import("./types").SurveyShareSource },
  ): Promise<void>;
  async submitPublicSurveyResponse(
    id: string,
    publicationId: string,
    answers: SurveyResponseAnswer[],
    options?: { shareSource?: import("./types").SurveyShareSource },
  ): Promise<void>;
  /** @deprecated Pass the rendered PublicSurvey or its publication ID. */
  async submitPublicSurveyResponse(
    id: string,
    answers: SurveyResponseAnswer[],
  ): Promise<void>;
  async submitPublicSurveyResponse(
    surveyOrId: PublicSurvey | string,
    publicationOrAnswers: string | SurveyResponseAnswer[],
    answersOrOptions?:
      | SurveyResponseAnswer[]
      | { shareSource?: import("./types").SurveyShareSource },
    explicitOptions?: { shareSource?: import("./types").SurveyShareSource },
  ): Promise<void> {
    const id =
      typeof surveyOrId === "string" ? surveyOrId : surveyOrId.survey.id;
    const publicationId =
      typeof surveyOrId === "string"
        ? typeof publicationOrAnswers === "string"
          ? publicationOrAnswers
          : undefined
        : surveyOrId.publication_id;
    const answers = Array.isArray(publicationOrAnswers)
      ? publicationOrAnswers
      : Array.isArray(answersOrOptions) ? answersOrOptions : [];
    const options = Array.isArray(answersOrOptions) ? explicitOptions : answersOrOptions;
    const source = options?.shareSource ?? "sdk";
    const endpoint = `/api/public/surveys/${encodeURIComponent(id)}/responses`;
    const payload = {
      ...(publicationId ? { publication_id: publicationId } : {}),
      answers,
    };
    try {
      await this.publicRequest<void>(endpoint, {
        method: "POST",
        body: JSON.stringify({ ...payload, share_source: source }),
      });
    } catch (error) {
      if (
        source !== "sdk" ||
        !(error instanceof PublicSurveyRequestError) ||
        error.status !== 400 ||
        error.apiError !== "Invalid share_source"
      ) throw error;
      // Older APIs reject the SDK source before storing the response.
      await this.publicRequest<void>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
  }

  /** Create a browser-only runtime. Importing the SDK remains safe in SSR. */
  createSurveyRuntime(): WebSurveyRuntime {
    return new WebSurveyRuntime(this);
  }

  /**
   * Fetch a single flag by key
   */
  async getFlag(key: string): Promise<Flag> {
    const cacheKey = `flag:${key}`;

    // Check cache first
    const cached = this.cache.get<Flag>(cacheKey);
    if (cached && !Array.isArray(cached)) {
      return cached;
    }

    const flag = await this.request<Flag>(
      `/api/flags/key/${encodeURIComponent(key)}`,
    );
    this.cache.set(cacheKey, flag, this.cacheTTL);
    return flag;
  }

  /**
   * Get a remotely evaluated flag value by key.
   */
  async getFlagValue<T extends FlagValue = FlagValue>(
    key: string,
    fallback: T | null = null,
  ): Promise<T | null> {
    const evaluation = await this.getFlagEvaluation<T>(key, fallback);
    return evaluation.value;
  }

  /**
   * Get a remotely evaluated flag value and its server-provided metadata.
   * `detail` is null when the key is absent or when an older server omits the
   * details map.
   */
  async getFlagEvaluation<T extends FlagValue = FlagValue>(
    key: string,
    fallback: T | null = null,
  ): Promise<FlagEvaluation<T>> {
    const response = await this.getEvaluation();
    const hasValue = Object.prototype.hasOwnProperty.call(response.flags, key);
    const detail = hasValue && Object.prototype.hasOwnProperty.call(response.details, key)
      ? (response.details[key] as EvaluationDetail<T>)
      : null;

    return {
      value: hasValue ? (response.flags[key] as T | null) : fallback,
      detail: detail || null,
    };
  }

  /**
   * Fetch all flags for the environment
   */
  async getFlags(): Promise<Flag[]> {
    const cacheKey = "flags:all";

    // Check cache first
    const cached = this.cache.get<Flag[]>(cacheKey);
    if (cached && Array.isArray(cached)) {
      return cached;
    }

    const response = await this.request<{
      flags: Flag[];
      count: number;
      project_id: number;
    }>("/api/flags");
    const flags = response.flags || [];
    this.cache.set(cacheKey, flags, this.cacheTTL);
    return flags;
  }

  /**
   * Evaluate all flag values using a one-off context without changing the
   * client's configured context.
   */
  async evaluate(
    context: EvaluationContext = this.evaluationContext,
  ): Promise<Record<string, FlagValue>> {
    const response = await this.evaluateDetailed(context);
    return response.flags;
  }

  /**
   * Evaluate all flags with a one-off context and include evaluation metadata.
   * This does not change or populate the configured-context cache.
   */
  async evaluateDetailed(
    context: EvaluationContext = this.evaluationContext,
  ): Promise<EvaluationResponse> {
    const response = await this.request<EvaluationResponse>("/api/evaluate", {
      method: "POST",
      body: JSON.stringify({
        context: copyEvaluationContext(context),
        ...(this.eventTracking ? { includeEventAttribution: true } : {}),
      }),
    });
    return {
      flags: response.flags || {},
      details: response.details || {},
    };
  }

  /** Send an outcome name for already measured assignments. Does not evaluate
   * flags, persist events, or retry ambiguous requests. Call from action handlers. */
  async track(name: string, options: TrackOptions = {}): Promise<TrackResult> {
    if (!/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(name))
      throw new EventTrackingError("Invalid event name");
    if (!this.eventTracking) return { accepted: 0, submitted: 0 };
    const receipts = options.evaluation
      ? Object.values(options.evaluation.details).reduce<EventAttribution[]>(
          (all, detail) => {
            if (detail.eventAttribution) all.push(detail.eventAttribution);
            return all;
          },
          [],
        )
      : [...this.receipts.values()];
    // Snapshot before the first await so an identity change cannot mix receipts.
    const tokens = [
      ...new Set(
        receipts
          .filter((receipt) => receipt.events.includes(name))
          .map((receipt) => receipt.token),
      ),
    ];
    let accepted = 0;
    for (let offset = 0; offset < tokens.length; offset += 64) {
      const assignments = tokens.slice(offset, offset + 64);
      let response: Response;
      let result: { accepted: number };
      try {
        ({ response, result } = await this.http.send(
          "/api/events",
          {
            method: "POST",
            headers: {
              "x-api-key": this.apiKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ name, assignments }),
          },
          async (response) => ({
            response,
            result: response.ok
              ? await response.json().catch(() => null)
              : null,
          }),
        ));
      } catch {
        throw new EventTrackingError(
          "Event delivery outcome is unknown; automatic retry is disabled",
          undefined,
          accepted,
        );
      }
      if (!response.ok)
        throw new EventTrackingError(
          `Event delivery failed (${response.status})`,
          response.status,
          accepted,
        );
      try {
        if (
          !Number.isSafeInteger(result.accepted) ||
          result.accepted < 0 ||
          result.accepted > assignments.length
        )
          throw new Error();
        accepted += result.accepted;
      } catch {
        throw new EventTrackingError(
          "Event delivery response is invalid; automatic retry is disabled",
          response.status,
          accepted,
        );
      }
    }
    return { accepted, submitted: tokens.length };
  }

  /**
   * Get the complete remotely evaluated response for the configured context.
   */
  async getEvaluation(): Promise<EvaluationResponse> {
    return this.fetchEvaluation(false);
  }

  private async fetchEvaluation(refresh: boolean): Promise<EvaluationResponse> {
    const contextVersion = this.evaluationContextVersion;
    const cacheKey = `evaluation:${contextVersion}`;
    const cached = this.cache.get<EvaluationResponse>(cacheKey);
    if (!refresh && cached) {
      return cached;
    }

    const pending = this.evaluationRequests.get(contextVersion);
    if (pending) {
      return pending;
    }

    const request = this.evaluateDetailed(this.evaluationContext)
      .then((response) => {
        if (contextVersion === this.evaluationContextVersion) {
          this.cache.set(cacheKey, response, this.cacheTTL);
          if (this.eventTracking && this.evaluationContext.targetingKey) {
            for (const [key, detail] of Object.entries(response.details)) {
              if (detail.eventAttribution) {
                this.receipts.set(key, {
                  ...detail.eventAttribution,
                  experimentVersion: detail.experimentVersion,
                });
              } else if (detail.reason === "SPLIT") {
                const previous = this.receipts.get(key);
                // A newly delivered, unmeasured version supersedes the prior
                // variant. Paused/fallback evaluations still retain receipts.
                if (
                  previous &&
                  previous.experimentVersion !== detail.experimentVersion
                )
                  this.receipts.delete(key);
              }
            }
          }
        }
        return response;
      })
      .finally(() => {
        this.evaluationRequests.delete(contextVersion);
      });
    this.evaluationRequests.set(contextVersion, request);
    return request;
  }

  /**
   * Get all remotely evaluated flag values for the configured context.
   */
  async getFlagValues(): Promise<Record<string, FlagValue>> {
    const response = await this.getEvaluation();
    return response.flags;
  }

  /**
   * Get evaluation metadata for every flag in the configured context.
   */
  async getEvaluationDetails(): Promise<Record<string, EvaluationDetail>> {
    const response = await this.getEvaluation();
    return response.details;
  }

  /**
   * Return a copy of the configured evaluation context.
   */
  getEvaluationContext(): EvaluationContext {
    return copyEvaluationContext(this.evaluationContext);
  }

  /**
   * Replace the configured evaluation context and invalidate evaluated values.
   */
  setEvaluationContext(context: EvaluationContext): void {
    const next = copyEvaluationContext(context);
    if (
      !context.targetingKey ||
      context.targetingKey !== this.evaluationContext.targetingKey
    )
      this.receipts.clear();
    this.invalidateEvaluationCache();
    this.evaluationContext = next;
    for (const listener of this.surveyContextListeners) listener();
  }

  /** Subscribe to explicit identity/context changes; returned cleanup removes the listener. */
  onSurveyContextChange(listener: () => void): () => void {
    this.surveyContextListeners.add(listener);
    return () => {
      this.surveyContextListeners.delete(listener);
    };
  }

  /**
   * Merge attributes into the configured evaluation context.
   */
  updateEvaluationContext(attributes: EvaluationContext): void {
    this.setEvaluationContext({ ...this.evaluationContext, ...attributes });
  }

  /**
   * Invalidate cache for a specific flag
   */
  invalidateFlag(key: string): void {
    this.cache.invalidate(`flag:${key}`);
    this.cache.invalidate("flags:all");
    this.invalidateEvaluationCache();
  }

  /**
   * Clear all cache
   */
  clearCache(): void {
    this.cache.clear();
    this.evaluationRequests.delete(this.evaluationContextVersion);
    this.surveyDeliveryRequests.delete(this.evaluationContextVersion);
    this.evaluationContextVersion += 1;
  }

  /**
   * Update cache TTL
   */
  setCacheTTL(ttl: number): void {
    this.cacheTTL = integer("cacheTTL", ttl);
    this.clearCache();
  }

  private invalidateEvaluationCache(): void {
    this.cache.invalidate(`evaluation:${this.evaluationContextVersion}`);
    this.cache.invalidate(`survey-delivery:${this.evaluationContextVersion}`);
    this.evaluationRequests.delete(this.evaluationContextVersion);
    this.surveyDeliveryRequests.delete(this.evaluationContextVersion);
    this.evaluationContextVersion += 1;
  }
}

/**
 * Factory function to create a FujiFlag client instance
 */
export function createFujiFlagClient(config: FujiFlagConfig): FujiFlagClient {
  return new FujiFlagClient(config);
}
