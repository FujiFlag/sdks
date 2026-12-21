import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FujiFlagProvider,
  FujiFlagClient,
  FujiFlagSurveyAutoDisplay,
  type FlagEvaluationResult,
  type FlagResult,
  type FlagValue,
  useEvaluationContext,
  useFlag,
  useFlags,
  useFlagEvaluation,
} from "../src";
import type { EvaluationContext } from "@fujiflag/js";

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

interface ContextControls {
  context: EvaluationContext;
  setEvaluationContext: (context: EvaluationContext) => void;
  updateEvaluationContext: (attributes: EvaluationContext) => void;
}

function FlagProbe<T extends FlagValue>({
  flagKey,
  fallback,
  observe,
}: {
  flagKey: string;
  fallback: T | null;
  observe: (result: FlagResult<T>) => void;
}) {
  observe(useFlag<T>(flagKey, fallback));
  return null;
}

function FlagEvaluationProbe<T extends FlagValue>({
  flagKey,
  fallback,
  observe,
}: {
  flagKey: string;
  fallback: T | null;
  observe: (result: FlagEvaluationResult<T>) => void;
}) {
  observe(useFlagEvaluation<T>(flagKey, fallback));
  return null;
}

function ContextProbe({
  observe,
}: {
  observe: (controls: ContextControls) => void;
}) {
  observe(useEvaluationContext());
  return null;
}

async function render(element: React.ReactElement): Promise<ReactTestRenderer> {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(element);
  });
  return renderer;
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

const renderers: ReactTestRenderer[] = [];

afterEach(() => {
  for (const renderer of renderers) {
    act(() => renderer.unmount());
  }
  renderers.length = 0;
  vi.unstubAllGlobals();
});

describe("React remote evaluation", () => {
  it("evaluates with provider context and refreshes when the context updates", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (_url: string, init?: RequestInit) => {
        const context = requestContext(init);
        return response({ subject: context.targetingKey });
      });
    vi.stubGlobal("fetch", fetchMock);
    let flag!: FlagResult<string>;
    let controls!: ContextControls;

    renderers.push(
      await render(
        <FujiFlagProvider
          config={{
            apiKey: "ff-pk-test",
            context: { targetingKey: "user-a", plan: "free" },
          }}
        >
          <FlagProbe
            flagKey="subject"
            fallback="fallback"
            observe={(result) => {
              flag = result;
            }}
          />
          <ContextProbe
            observe={(value) => {
              controls = value;
            }}
          />
        </FujiFlagProvider>,
      ),
    );
    await flush();

    expect(flag).toMatchObject({
      value: "user-a",
      loading: false,
      error: null,
    });
    expect(controls.context).toEqual({
      targetingKey: "user-a",
      plan: "free",
    });

    await act(async () => {
      controls.updateEvaluationContext({
        targetingKey: "user-b",
        plan: "pro",
      });
    });
    await flush();

    expect(flag).toMatchObject({
      value: "user-b",
      loading: false,
      error: null,
    });
    expect(controls.context).toEqual({
      targetingKey: "user-b",
      plan: "pro",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses the hook fallback when the evaluated response omits a flag", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({})));
    let flag!: FlagResult<boolean>;

    renderers.push(
      await render(
        <FujiFlagProvider config={{ apiKey: "ff-pk-test" }}>
          <FlagProbe
            flagKey="missing"
            fallback={false}
            observe={(result) => {
              flag = result;
            }}
          />
        </FujiFlagProvider>,
      ),
    );
    await flush();

    expect(flag).toEqual({ value: false, loading: false, error: null });
  });

  it("exposes stable experiment assignment metadata", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response(
          { checkout: true },
          {
            checkout: {
              value: true,
              reason: "SPLIT",
              variant: "treatment",
              experimentKey: "checkout",
              experimentVersion: 2,
            },
          },
        ),
      ),
    );
    let flag!: FlagEvaluationResult<boolean>;

    renderers.push(
      await render(
        <FujiFlagProvider
          config={{
            apiKey: "ff-pk-test",
            context: { targetingKey: "subject-a" },
          }}
        >
          <FlagEvaluationProbe
            flagKey="checkout"
            fallback={false}
            observe={(result) => {
              flag = result;
            }}
          />
        </FujiFlagProvider>,
      ),
    );
    await flush();

    expect(flag).toEqual({
      value: true,
      detail: {
        value: true,
        reason: "SPLIT",
        variant: "treatment",
        experimentKey: "checkout",
        experimentVersion: 2,
      },
      loading: false,
      error: null,
    });
  });

  it("refreshes when provider context configuration changes", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (_url: string, init?: RequestInit) => {
        const context = requestContext(init);
        return response({ subject: context.targetingKey });
      });
    vi.stubGlobal("fetch", fetchMock);
    let flag!: FlagResult<string>;
    const observe = (result: FlagResult<string>) => {
      flag = result;
    };
    const renderer = await render(
      <FujiFlagProvider
        config={{
          apiKey: "ff-pk-test",
          context: { targetingKey: "configured-a" },
        }}
      >
        <FlagProbe flagKey="subject" fallback="fallback" observe={observe} />
      </FujiFlagProvider>,
    );
    renderers.push(renderer);
    await flush();
    expect(flag.value).toBe("configured-a");

    await act(async () => {
      renderer.update(
        <FujiFlagProvider
          config={{
            apiKey: "ff-pk-test",
            context: { targetingKey: "configured-b" },
          }}
        >
          <FlagProbe flagKey="subject" fallback="fallback" observe={observe} />
        </FujiFlagProvider>,
      );
    });
    await flush();

    expect(flag).toMatchObject({
      value: "configured-b",
      loading: false,
      error: null,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports loading and request errors without exposing context values", async () => {
    let resolveRequest!: (value: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(
        new Promise<Response>((resolve) => {
          resolveRequest = resolve;
        }),
      ),
    );
    let flag!: FlagResult<boolean>;

    renderers.push(
      await render(
        <FujiFlagProvider
          config={{
            apiKey: "ff-pk-test",
            maxRetries: 0,
            context: { targetingKey: "private-subject" },
          }}
        >
          <FlagProbe
            flagKey="checkout"
            fallback={false}
            observe={(result) => {
              flag = result;
            }}
          />
        </FujiFlagProvider>,
      ),
    );

    expect(flag.loading).toBe(true);
    await act(async () => {
      resolveRequest({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      } as Response);
    });
    await flush();

    expect(flag.loading).toBe(false);
    expect(flag.value).toBeNull();
    expect(flag.error?.message).toBe(
      "API request failed: Internal Server Error",
    );
    expect(flag.error?.message).not.toContain("private-subject");
  });

  it("isolates evaluation state between provider trees", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (_url: string, init?: RequestInit) => {
        const context = requestContext(init);
        return response({ subject: context.targetingKey });
      });
    vi.stubGlobal("fetch", fetchMock);
    let firstFlag!: FlagResult<string>;
    let secondFlag!: FlagResult<string>;
    let firstControls!: ContextControls;

    renderers.push(
      await render(
        <>
          <FujiFlagProvider
            config={{
              apiKey: "ff-pk-first",
              context: { targetingKey: "first-user" },
            }}
          >
            <FlagProbe
              flagKey="subject"
              fallback="fallback"
              observe={(result) => {
                firstFlag = result;
              }}
            />
            <ContextProbe
              observe={(value) => {
                firstControls = value;
              }}
            />
          </FujiFlagProvider>
          <FujiFlagProvider
            config={{
              apiKey: "ff-pk-second",
              context: { targetingKey: "second-user" },
            }}
          >
            <FlagProbe
              flagKey="subject"
              fallback="fallback"
              observe={(result) => {
                secondFlag = result;
              }}
            />
          </FujiFlagProvider>
        </>,
      ),
    );
    await flush();

    expect(firstFlag.value).toBe("first-user");
    expect(secondFlag.value).toBe("second-user");

    await act(async () => {
      firstControls.setEvaluationContext({ targetingKey: "first-user-next" });
    });
    await flush();

    expect(firstFlag.value).toBe("first-user-next");
    expect(secondFlag.value).toBe("second-user");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});


describe("automatic survey host", () => {
  it("starts one runtime, keeps it across callback changes and destroys it on unmount", async () => {
    const loadSurveys = vi.fn().mockResolvedValue([]), destroy = vi.fn();
    const spy = vi.spyOn(FujiFlagClient.prototype, "createSurveyRuntime").mockReturnValue({ loadSurveys, destroy } as unknown as ReturnType<FujiFlagClient["createSurveyRuntime"]>);
    let renderer: ReactTestRenderer | undefined;
    try {
      const firstError = vi.fn(), secondError = vi.fn();
      const view = (onError: (error: Error) => void) => <FujiFlagProvider config={{ apiKey: "ff-pk-auto" }}><FujiFlagSurveyAutoDisplay onError={onError} /></FujiFlagProvider>;
      renderer = await render(view(firstError)); await flush();
      expect(loadSurveys).toHaveBeenCalledWith(expect.objectContaining({ autoDisplay: true }));
      await act(async () => renderer!.update(view(secondError)));
      expect(spy).toHaveBeenCalledTimes(1);
      const handler = loadSurveys.mock.calls[0][0].onError;
      handler(new Error("refresh failed"));
      expect(secondError).toHaveBeenCalledTimes(1); expect(firstError).not.toHaveBeenCalled();
      act(() => renderer!.unmount()); renderer = undefined;
      expect(destroy).toHaveBeenCalledTimes(1);
    } finally { if (renderer) act(() => renderer!.unmount()); spy.mockRestore(); }
  });
});

it("updates mounted flags from a single poll even with caching disabled", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValueOnce(response({ beta: false }))
    .mockResolvedValue(response({ beta: true }));
  vi.stubGlobal("fetch", fetch);
  let tree!: ReactTestRenderer;
  function Probe() {
    const flag = useFlag("beta");
    const all = useFlags();
    return <span>{String(flag.value)}-{String(all.flags.beta)}</span>;
  }
  try {
    await act(async () => {
      tree = create(<FujiFlagProvider config={{ apiKey: "test", refreshInterval: 100, cacheTTL: 0 }}>
        <Probe />
      </FujiFlagProvider>);
    });
    expect(tree.root.findByType("span").children.join("")).toBe("false-false");
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(tree.root.findByType("span").children.join("")).toBe("true-true");
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => tree?.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("clears metadata when a poll removes a flag with a prototype name", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(response({ constructor: true }, { constructor: { reason: "SPLIT" } }))
    .mockResolvedValue(response({})));
  const observe = vi.fn();
  let tree: ReactTestRenderer | undefined;
  try {
    tree = await render(
      <FujiFlagProvider config={{ apiKey: "test", refreshInterval: 100 }}>
        <FlagEvaluationProbe flagKey="constructor" fallback={false} observe={observe} />
      </FujiFlagProvider>,
    );
    expect(observe).toHaveBeenLastCalledWith(expect.objectContaining({ value: true }));
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(observe).toHaveBeenLastCalledWith(expect.objectContaining({ value: false, detail: null }));
  } finally {
    await act(async () => { tree?.unmount(); });
    vi.useRealTimers();
  }
});

it("uses the latest inline object fallback without fetching again", async () => {
  const fetch = vi.fn().mockResolvedValue(response({}));
  vi.stubGlobal("fetch", fetch);
  let renders = 0;
  function Probe({ color }: { color: string }) {
    if (++renders > 12) throw new Error("unexpected render loop");
    const { value } = useFlag("theme", { color });
    return <span>{value?.color}</span>;
  }
  const app = (color: string) => (
    <FujiFlagProvider config={{ apiKey: "test", cacheTTL: 0 }}>
      <Probe color={color} />
    </FujiFlagProvider>
  );
  const tree = await render(app("red"));
  try {
    expect(tree.root.findByType("span").children).toEqual(["red"]);
    await act(async () => { tree.update(app("blue")); });
    expect(tree.root.findByType("span").children).toEqual(["blue"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => { tree.unmount(); });
  }
});
