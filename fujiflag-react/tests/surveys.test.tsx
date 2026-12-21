import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import {
  FujiFlagClient,
  FujiFlagProvider,
  FujiFlagSurveyHost,
  useSurveyDeliveries,
  useFlags,
  useFlagEvaluation,
  type DeliveredSurvey,
} from "../src";

let tree: ReactTestRenderer | undefined;
afterEach(async () => {
  await act(async () => {
    tree?.unmount();
  });
  tree = undefined;
  vi.restoreAllMocks();
});

it("remounts an inline survey when the environment changes and destroys both runtimes", async () => {
  const mountSurvey = vi.fn();
  const destroy = vi.fn();
  const loadSurveys = vi.fn().mockResolvedValue([]);
  vi.spyOn(FujiFlagClient.prototype, "createSurveyRuntime").mockImplementation(
    () =>
      ({ mountSurvey, destroy, loadSurveys }) as unknown as ReturnType<
        FujiFlagClient["createSurveyRuntime"]
      >,
  );
  const host = (apiKey: string) => (
    <FujiFlagProvider config={{ apiKey }}>
      <FujiFlagSurveyHost surveyId="survey" />
    </FujiFlagProvider>
  );
  const target = {};
  await act(async () => {
    tree = create(host("first"), { createNodeMock: () => target });
  });
  expect(mountSurvey).toHaveBeenCalledWith("survey", target);
  await act(async () => {
    tree!.update(host("second"));
  });
  expect(destroy).toHaveBeenCalledTimes(1);
  expect(mountSurvey).toHaveBeenCalledTimes(2);
  await act(async () => {
    tree!.unmount();
  });
  expect(destroy).toHaveBeenCalledTimes(2);
});

it("discards late surveys and surfaces delivery errors for the current client", async () => {
  let resolve!: (value: DeliveredSurvey[]) => void;
  vi.spyOn(FujiFlagClient.prototype, "getSurveyDeliveries")
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValueOnce([{} as DeliveredSurvey])
    .mockRejectedValueOnce(new Error("offline"));
  function Probe() {
    const { surveys, loading, error } = useSurveyDeliveries();
    return (
      <span>{loading ? "loading" : (error?.message ?? surveys.length)}</span>
    );
  }
  const app = (apiKey: string) => (
    <FujiFlagProvider config={{ apiKey }}>
      <Probe />
    </FujiFlagProvider>
  );
  const result = () => tree!.root.findByType("span").children.join("");
  await act(async () => {
    tree = create(app("first"));
  });
  expect(result()).toBe("loading");
  await act(async () => {
    tree!.update(app("second"));
  });
  await act(async () => {
    resolve([]);
  });
  expect(result()).toBe("1");
  await act(async () => {
    tree!.update(app("third"));
  });
  expect(result()).toBe("offline");
});

it("clears previous results when the new provider configuration is invalid", async () => {
  vi.spyOn(FujiFlagClient.prototype, "getSurveyDeliveries").mockResolvedValue([
    {} as DeliveredSurvey,
  ]);
  vi.spyOn(FujiFlagClient.prototype, "getEvaluation").mockResolvedValue({
    flags: { beta: true },
    details: {},
  });
  const observe = vi.fn();
  function Probe() {
    observe(useFlags(), useFlagEvaluation("beta"), useSurveyDeliveries());
    return null;
  }
  const app = (apiKey: string) => (
    <FujiFlagProvider config={{ apiKey }}>
      <Probe />
    </FujiFlagProvider>
  );
  await act(async () => {
    tree = create(app("first"));
  });
  expect(observe).toHaveBeenLastCalledWith(
    expect.objectContaining({ flags: { beta: true } }),
    expect.objectContaining({ value: true }),
    expect.objectContaining({ surveys: [{}] }),
  );
  await act(async () => {
    tree!.update(app(""));
  });
  expect(observe).toHaveBeenLastCalledWith(
    expect.objectContaining({ flags: {}, error: expect.any(Error) }),
    expect.objectContaining({ value: null, error: expect.any(Error) }),
    expect.objectContaining({ surveys: [], error: expect.any(Error) }),
  );
});
