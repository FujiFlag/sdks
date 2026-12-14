import { afterEach, expect, it, vi } from "vitest";
import { createClient } from "../src";

const config = { apiKey: "test" };
const success = (value: boolean) => Response.json({ flags: { beta: value } });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  { apiKey: " " },
  { baseURL: "file:///tmp" },
  { baseURL: "not-a-url" },
  { cacheTTL: -1 },
  { requestTimeout: 0 },
  { maxRetries: 6 },
  { refreshInterval: Infinity },
  { context: { score: NaN } },
])("rejects invalid settings %o", (options) => {
  expect(() => createClient({ ...config, ...options })).toThrow();
});

it("disables caching immediately and at construction", async () => {
  const fetch = vi.fn().mockImplementation(async () => success(true));
  vi.stubGlobal("fetch", fetch);
  const client = createClient(config);
  await client.getEvaluation();
  client.setCacheTTL(0);
  await client.getEvaluation();
  await client.getEvaluation();
  const other = createClient({ ...config, cacheTTL: 0 });
  await other.getEvaluation();
  await other.getEvaluation();
  expect(fetch).toHaveBeenCalledTimes(5);
});

it("backs off for network errors and transient HTTP failures", async () => {
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(success(true));
  vi.stubGlobal("fetch", fetch);
  const result = createClient(config).getFlagValue("beta");
  await vi.advanceTimersByTimeAsync(599);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await expect(result).resolves.toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

it("aborts stalled reads and exhausts the configured retry budget", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(
    (_url, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason));
      }),
  );
  vi.stubGlobal("fetch", fetch);
  const client = createClient({ ...config, requestTimeout: 50, maxRetries: 1 });
  const result = expect(client.getFlags()).rejects.toThrow(/timed out/);
  await vi.advanceTimersByTimeAsync(300);
  await result;
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it("never retries submissions or authentication failures", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  vi.stubGlobal("fetch", fetch);
  const client = createClient(config);
  await expect(
    client.submitPublicSurveyResponse("id", "publication", []),
  ).rejects.toMatchObject({ status: 503 });
  await expect(client.getFlags()).rejects.toThrow("Invalid API key");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("ignores obsolete polls and keeps the last good evaluation on failure", async () => {
  vi.useFakeTimers();
  let finish!: (response: Response) => void;
  const fetch = vi
    .fn()
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce(success(true))
    .mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetch);
  const client = createClient({
    ...config,
    refreshInterval: 100,
    maxRetries: 0,
  });
  const listener = vi.fn();
  client.onRefresh(listener);
  await vi.advanceTimersByTimeAsync(200);
  expect(fetch).toHaveBeenCalledTimes(1);
  client.setEvaluationContext({ targetingKey: "new" });
  finish(success(false));
  await vi.advanceTimersByTimeAsync(200);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(await client.getFlagValue("beta")).toBe(true);
  client.stopPolling();
  expect(vi.getTimerCount()).toBe(0);
});

it("times out while reading the body and clears the timer", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, { signal }) => ({
      ok: true,
      status: 200,
      json: () =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        }),
    })),
  );
  const client = createClient({
    ...config,
    requestTimeout: 100,
    maxRetries: 0,
  });
  const result = expect(client.getEvaluation()).rejects.toThrow(/timed out/);
  await vi.advanceTimersByTimeAsync(100);
  await result;
  expect(vi.getTimerCount()).toBe(0);
});
