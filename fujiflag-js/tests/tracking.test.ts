import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFujiFlagClient,
  EventTrackingError,
  type EvaluationResponse,
} from "../src";
const evaluation = (token = "receipt"): EvaluationResponse => ({
  flags: { checkout: true },
  details: {
    checkout: {
      value: true,
      reason: "SPLIT",
      eventAttribution: { token, events: ["checkout_completed"] },
    },
  },
});
const response = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as Response;
afterEach(() => vi.unstubAllGlobals());
describe("outcome tracking", () => {
  it("is opt in and never evaluates during track", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(
      await createFujiFlagClient({ apiKey: "test" }).track(
        "checkout_completed",
      ),
    ).toEqual({ accepted: 0, submitted: 0 });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("keeps receipts through attribute changes and cache invalidation, clears on identity changes", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(evaluation()))
      .mockResolvedValue(response({ accepted: 1 }, 202));
    vi.stubGlobal("fetch", fetch);
    const client = createFujiFlagClient({
      apiKey: "test",
      eventTracking: true,
      context: { targetingKey: "a", plan: "free" },
    });
    await client.getFlagValue("checkout");
    expect(
      JSON.parse(fetch.mock.calls[0][1].body).includeEventAttribution,
    ).toBe(true);
    client.updateEvaluationContext({ plan: "paid" });
    client.clearCache();
    expect(await client.track("checkout_completed")).toEqual({
      accepted: 1,
      submitted: 1,
    });
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
      name: "checkout_completed",
      assignments: ["receipt"],
    });
    client.setEvaluationContext({ targetingKey: "b" });
    expect(await client.track("checkout_completed")).toEqual({
      accepted: 0,
      submitted: 0,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("ignores stale evaluations after an identity change", async () => {
    let resolve!: (value: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((r) => (resolve = r))),
    );
    const client = createFujiFlagClient({
      apiKey: "test",
      eventTracking: true,
      context: { targetingKey: "a" },
    });
    const pending = client.getEvaluation();
    client.setEvaluationContext({ targetingKey: "b" });
    resolve(response(evaluation()));
    await pending;
    expect(await client.track("checkout_completed")).toEqual({
      accepted: 0,
      submitted: 0,
    });
  });
  it("one-off attribution must be explicit and unknown events are no-ops", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(evaluation()))
      .mockResolvedValue(response({ accepted: 1 }, 202));
    vi.stubGlobal("fetch", fetch);
    const client = createFujiFlagClient({
      apiKey: "test",
      eventTracking: true,
    });
    const oneoff = await client.evaluateDetailed({ targetingKey: "request-a" });
    expect((await client.track("checkout_completed")).submitted).toBe(0);
    expect(
      (await client.track("unknown", { evaluation: oneoff })).submitted,
    ).toBe(0);
    expect(
      (await client.track("checkout_completed", { evaluation: oneoff }))
        .accepted,
    ).toBe(1);
  });
  it("chunks disjoint receipts and filters event names", async () => {
    const data: EvaluationResponse = { flags: {}, details: {} };
    for (let i = 0; i < 70; i++)
      data.details[`flag${i}`] = {
        value: true,
        reason: "SPLIT",
        eventAttribution: { token: `t${i}`, events: ["checkout_completed"] },
      };
    const fetch = vi
      .fn()
      .mockImplementation((_url: string, init: RequestInit) =>
        Promise.resolve(
          response(
            { accepted: JSON.parse(String(init.body)).assignments.length },
            202,
          ),
        ),
      );
    vi.stubGlobal("fetch", fetch);
    const client = createFujiFlagClient({
      apiKey: "test",
      eventTracking: true,
    });
    expect(
      await client.track("checkout_completed", { evaluation: data }),
    ).toEqual({ accepted: 70, submitted: 70 });
    expect(
      fetch.mock.calls.map(
        (call) => JSON.parse(call[1].body).assignments.length,
      ),
    ).toEqual([64, 6]);
  });
  it("does not retry ambiguity or throttling and leaves evaluation usable", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(response({}, 429))
      .mockResolvedValue(response(evaluation()));
    vi.stubGlobal("fetch", fetch);
    const client = createFujiFlagClient({
      apiKey: "test",
      eventTracking: true,
    });
    await expect(
      client.track("checkout_completed", { evaluation: evaluation() }),
    ).rejects.toBeInstanceOf(EventTrackingError);
    expect(fetch).toHaveBeenCalledTimes(1);
    await expect(
      client.track("checkout_completed", { evaluation: evaluation() }),
    ).rejects.toMatchObject({ status: 429 });
    expect(await client.getFlagValue("checkout")).toBe(true);
  });
  it("rejects invalid names before submitting", async () => {
    await expect(
      createFujiFlagClient({ apiKey: "test" }).track("bad name"),
    ).rejects.toBeInstanceOf(EventTrackingError);
  });
});

it("does not attribute a newly delivered unmeasured version to a prior version", async () => {
  const first = evaluation();
  first.details.checkout.experimentVersion = 1;
  const second = evaluation();
  second.details.checkout.experimentVersion = 2;
  delete second.details.checkout.eventAttribution;
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response(first))
    .mockResolvedValueOnce(response(second));
  vi.stubGlobal("fetch", fetch);
  const client = createFujiFlagClient({
    apiKey: "test",
    eventTracking: true,
    context: { targetingKey: "a" },
  });
  await client.getEvaluation();
  client.clearCache();
  await client.getEvaluation();
  expect(await client.track("checkout_completed")).toEqual({
    accepted: 0,
    submitted: 0,
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});
