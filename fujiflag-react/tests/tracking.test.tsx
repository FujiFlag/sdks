import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import {
  FujiFlagProvider,
  useFujiFlag,
  type FujiFlagClient,
  type FujiFlagConfig,
} from "../src";
afterEach(() => vi.unstubAllGlobals());
it("forwards eventTracking and preserves same-identity attribution through provider updates", async () => {
  const fetch = vi.fn().mockImplementation((url: string) =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: async () =>
        url.endsWith("/events")
          ? { accepted: 1 }
          : {
              flags: { checkout: true },
              details: {
                checkout: {
                  value: true,
                  reason: "SPLIT",
                  eventAttribution: {
                    token: "receipt",
                    events: ["checkout_completed"],
                  },
                },
              },
            },
    }),
  );
  vi.stubGlobal("fetch", fetch);
  let client: FujiFlagClient | null = null;
  function Probe() {
    client = useFujiFlag();
    return null;
  }
  let renderer!: ReactTestRenderer;
  const config: FujiFlagConfig = {
    apiKey: "test",
    eventTracking: true,
    context: { targetingKey: "subject-a", plan: "free" },
  };
  await act(async () => {
    renderer = create(
      <FujiFlagProvider config={config}>
        <Probe />
      </FujiFlagProvider>,
    );
  });
  const initial = client!;
  await initial.getFlagValue("checkout");
  expect(JSON.parse(fetch.mock.calls[0][1].body).includeEventAttribution).toBe(
    true,
  );
  await act(async () =>
    renderer.update(
      <FujiFlagProvider
        config={{
          ...config,
          context: { targetingKey: "subject-a", plan: "paid" },
        }}
      >
        <Probe />
      </FujiFlagProvider>,
    ),
  );
  expect(client).toBe(initial);
  expect((await initial.track("checkout_completed")).accepted).toBe(1);
  await act(async () =>
    renderer.update(
      <FujiFlagProvider
        config={{ ...config, context: { targetingKey: "subject-b" } }}
      >
        <Probe />
      </FujiFlagProvider>,
    ),
  );
  expect((await initial.track("checkout_completed")).submitted).toBe(0);
  await act(async () =>
    renderer.update(
      <FujiFlagProvider config={{ ...config, eventTracking: false }}>
        <Probe />
      </FujiFlagProvider>,
    ),
  );
  expect(client).not.toBe(initial);
  expect((await client!.track("checkout_completed")).submitted).toBe(0);
  await act(async () => renderer.unmount());
});
