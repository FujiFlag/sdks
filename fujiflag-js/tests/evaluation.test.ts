import { afterEach, describe, expect, it, vi } from "vitest";
import { createFujiFlagClient, type PublicSurvey } from "../src";

function response(
  flags: Record<string, unknown>,
  details: Record<string, unknown> = {},
): Response {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    json: vi.fn().mockResolvedValue({ flags, details }),
  } as unknown as Response;
}

function requestContext(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)).context;
}

function surveyResponse(subject: string): Response {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    json: vi.fn().mockResolvedValue({ surveys: [{ subject }] }),
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("remote evaluation", () => {
  it("posts the configured context to the bulk evaluation endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ checkout: true }));
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      baseURL: "https://flags.example.com",
      context: {
        targetingKey: "user-123",
        plan: "pro",
        beta: true,
        seats: 12,
      },
    });

    await expect(client.getFlagValues()).resolves.toEqual({ checkout: true });
    await expect(client.getFlagValues()).resolves.toEqual({ checkout: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://flags.example.com/api/evaluate");
    expect(init).toMatchObject({
      method: "POST",
      headers: {
        "x-api-key": "ff-pk-test",
        "Content-Type": "application/json",
      },
    });
    expect(JSON.parse(String(init.body))).toEqual({
      context: {
        targetingKey: "user-123",
        plan: "pro",
        beta: true,
        seats: 12,
      },
    });
  });

  it("replaces and updates context while invalidating evaluated values", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (_url: string, init?: RequestInit) =>
        response({ context: requestContext(init) }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      context: { targetingKey: "original", plan: "free" },
    });

    await client.getFlagValues();
    client.setEvaluationContext({ targetingKey: "replacement" });
    await expect(client.getFlagValues()).resolves.toEqual({
      context: { targetingKey: "replacement" },
    });

    client.updateEvaluationContext({ plan: "pro", beta: true });
    await expect(client.getFlagValues()).resolves.toEqual({
      context: { targetingKey: "replacement", plan: "pro", beta: true },
    });

    client.updateEvaluationContext({ plan: undefined });
    expect(client.getEvaluationContext()).toEqual({
      targetingKey: "replacement",
      beta: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("returns caller fallbacks for missing keys without replacing falsey values", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(response({ disabled: false, count: 0, label: "" }));
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({ apiKey: "ff-pk-test" });

    await expect(client.getFlagValue("disabled", true)).resolves.toBe(false);
    await expect(client.getFlagValue("count", 10)).resolves.toBe(0);
    await expect(client.getFlagValue("label", "fallback")).resolves.toBe("");
    await expect(client.getFlagValue("missing", "fallback")).resolves.toBe(
      "fallback",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(requestContext(init)).toEqual({});
  });

  it("coalesces concurrent evaluations for the same context", async () => {
    let resolveRequest!: (value: Response) => void;
    const fetchMock = vi.fn().mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveRequest = resolve;
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      context: { targetingKey: "same-user" },
    });

    const first = client.getFlagValues();
    const second = client.getFlagValues();
    resolveRequest(response({ enabled: true }));

    await expect(first).resolves.toEqual({ enabled: true });
    await expect(second).resolves.toEqual({ enabled: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never serves a stale in-flight response to a new context", async () => {
    const resolvers = new Map<string, (value: Response) => void>();
    const fetchMock = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((resolve) => {
          const context = requestContext(init);
          resolvers.set(String(context.targetingKey), resolve);
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      context: { targetingKey: "old-user" },
    });

    const oldRequest = client.getFlagValues();
    client.setEvaluationContext({ targetingKey: "new-user" });
    const newRequest = client.getFlagValues();

    resolvers.get("new-user")?.(response({ subject: "new-user" }));
    await expect(newRequest).resolves.toEqual({ subject: "new-user" });
    resolvers.get("old-user")?.(response({ subject: "old-user" }));
    await expect(oldRequest).resolves.toEqual({ subject: "old-user" });

    await expect(client.getFlagValues()).resolves.toEqual({
      subject: "new-user",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("supports uncached one-off evaluation without changing client context", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (_url: string, init?: RequestInit) => {
        const context = requestContext(init);
        return response({ subject: context.targetingKey });
      });
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      context: { targetingKey: "configured" },
    });

    await expect(
      client.evaluate({ targetingKey: "one-off", organizationId: "org-1" }),
    ).resolves.toEqual({ subject: "one-off" });
    expect(client.getEvaluationContext()).toEqual({
      targetingKey: "configured",
    });
    await expect(client.getFlagValues()).resolves.toEqual({
      subject: "configured",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns experiment metadata without an additional request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response(
        { checkout: true },
        {
          checkout: {
            value: true,
            reason: "SPLIT",
            variant: "treatment",
            experimentKey: "checkout",
            experimentVersion: 3,
          },
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      context: { targetingKey: "subject-1" },
    });

    await expect(client.getFlagValue("checkout", false)).resolves.toBe(true);
    await expect(
      client.getFlagEvaluation<boolean>("checkout", false),
    ).resolves.toEqual({
      value: true,
      detail: {
        value: true,
        reason: "SPLIT",
        variant: "treatment",
        experimentKey: "checkout",
        experimentVersion: 3,
      },
    });
    await expect(client.getEvaluationDetails()).resolves.toEqual({
      checkout: {
        value: true,
        reason: "SPLIT",
        variant: "treatment",
        experimentKey: "checkout",
        experimentVersion: 3,
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns null detail for missing keys and older responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ enabled: true })),
    );
    const client = createFujiFlagClient({ apiKey: "ff-pk-test" });

    await expect(
      client.getFlagEvaluation<boolean>("enabled", false),
    ).resolves.toEqual({
      value: true,
      detail: null,
    });
    await expect(
      client.getFlagEvaluation<boolean>("missing", false),
    ).resolves.toEqual({
      value: false,
      detail: null,
    });
  });

  it("supports detailed one-off evaluation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        response(
          { checkout: false },
          { checkout: { value: false, reason: "FALLBACK" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      context: { targetingKey: "configured" },
    });

    await expect(
      client.evaluateDetailed({ targetingKey: "one-off" }),
    ).resolves.toEqual({
      flags: { checkout: false },
      details: { checkout: { value: false, reason: "FALLBACK" } },
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(requestContext(init)).toEqual({ targetingKey: "one-off" });
    expect(client.getEvaluationContext()).toEqual({
      targetingKey: "configured",
    });
  });

  it("does not include context attributes in evaluation errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        statusText: "Bad Request",
      } as Response),
    );
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      context: { targetingKey: "private-subject", plan: "secret-plan" },
    });

    const error = await client.getFlagValues().catch((caught) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("API request failed: Bad Request");
    expect(error.message).not.toContain("private-subject");
    expect(error.message).not.toContain("secret-plan");
  });
});

describe("survey delivery evaluation", () => {
  it("posts configured context and isolates its cache by context version", async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const context = requestContext(init);
      return surveyResponse(String(context.targetingKey));
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({ apiKey: "ff-pk-test", context: { targetingKey: "first", plan: "pro" } });

    await client.getSurveyDeliveries();
    await client.getSurveyDeliveries();
    client.setEvaluationContext({ targetingKey: "second" });
    await client.getSurveyDeliveries();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.fujiflag.com/api/survey-delivery");
    expect(requestContext(fetchMock.mock.calls[0]?.[1] as RequestInit)).toEqual({ targetingKey: "first", plan: "pro" });
    expect(requestContext(fetchMock.mock.calls[1]?.[1] as RequestInit)).toEqual({ targetingKey: "second" });
  });

  it("supports an uncached one-off context without mutating configured context", async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => surveyResponse(String(requestContext(init).targetingKey)));
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({ apiKey: "ff-pk-test", context: { targetingKey: "configured" } });

    await client.evaluateSurveyDeliveries({ targetingKey: "one-off" });
    await client.getSurveyDeliveries();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(client.getEvaluationContext()).toEqual({ targetingKey: "configured" });
  });
});

describe("survey response submission", () => {
  it("submits the publication from the rendered survey contract", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      statusText: "Created",
      json: vi.fn().mockResolvedValue({ id: 1 }),
    } as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({
      apiKey: "ff-pk-test",
      baseURL: "https://flags.example.com",
    });
    const survey: PublicSurvey = {
      version: 2,
      publication_id: "ef47a74a-a504-4350-b829-0713a899ecf8",
      publication_version: 3,
      survey: { id: "feedback", title: "Feedback", description: "" },
      appearance: {
        accent_color: "#f97316",
        background_color: "#f9fafb",
        font_family: "sans",
        button_shape: "rounded",
      },
      questions: [{
        id: "7",
        type: "text",
        title: "What changed?",
        required: true,
        settings: { version: 1 },
      }],
    };

    await client.submitPublicSurveyResponse(survey, [
      { question_id: "7", value: "Everything" },
    ]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://flags.example.com/api/public/surveys/feedback/responses");
    expect(JSON.parse(String(init.body))).toEqual({
      publication_id: survey.publication_id,
      answers: [{ question_id: "7", value: "Everything" }],
      share_source: "sdk",
    });
    expect((init.headers as Record<string, string>)["x-api-key"]).toBeUndefined();
    await client.submitPublicSurveyResponse(survey, [
      { question_id: "7", value: "Shared invitation" },
    ], { shareSource: "email" });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({
      publication_id: survey.publication_id,
      answers: [{ question_id: "7", value: "Shared invitation" }],
      share_source: "email",
    });
    await client.submitPublicSurveyResponse("feedback", survey.publication_id, [], { shareSource: "embed" });
    expect(JSON.parse(String(fetchMock.mock.calls[2][1].body))).toEqual({
      publication_id: survey.publication_id,
      answers: [],
      share_source: "embed",
    });
  });

  it("keeps the temporary legacy no-publication signature", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      statusText: "Created",
      json: vi.fn().mockResolvedValue({ id: 1 }),
    } as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({ apiKey: "ff-pk-test" });

    await client.submitPublicSurveyResponse("feedback", [
      { question_id: "7", value: "Legacy" },
    ]);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      answers: [{ question_id: "7", value: "Legacy" }],
      share_source: "sdk",
    });
  });

  it("includes the custom closed message in the SDK error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: "SURVEY_CLOSING_DATE_REACHED", message: "We have enough feedback." }), { status: 410 }),
    ));
    const client = createFujiFlagClient({ apiKey: "ff-pk-test" });
    await expect(client.getPublicSurvey("feedback")).rejects.toMatchObject({
      status: 410,
      closedMessage: "We have enough feedback.",
    });
  });

  it("can submit to an older API that rejects SDK attribution", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Invalid share_source" }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 1 }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Invalid answer" }), { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = createFujiFlagClient({ apiKey: "ff-pk-test" });
    const answers = [{ question_id: "7", value: "Legacy server" }];

    await client.submitPublicSurveyResponse("feedback", "publication-id", answers);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      publication_id: "publication-id",
      answers,
      share_source: "sdk",
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({
      publication_id: "publication-id",
      answers,
    });
    await expect(
      client.submitPublicSurveyResponse("feedback", "publication-id", answers),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

it("ignores inherited metadata and details for missing flags", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    response({ constructor: false }, { missing: { reason: "SPLIT" } }),
  ));
  const client = createFujiFlagClient({ apiKey: "test" });
  for (const key of ["constructor", "toString", "__proto__", "missing"]) {
    await expect(client.getFlagEvaluation(key, true)).resolves.toEqual({
      value: key !== "constructor",
      detail: null,
    });
  }
});
