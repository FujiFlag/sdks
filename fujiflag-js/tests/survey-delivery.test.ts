import { Window, type HTMLElement as TestElement, type HTMLButtonElement as TestButton, type HTMLFormElement as TestForm } from "happy-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WebSurveyRuntime } from "../src/survey-runtime";
import { PublicSurveyRequestError } from "../src/survey-error";
import { matchesSurveyPage } from "../src/survey-delivery-runtime";
import type { FujiFlagClient } from "../src/client";
import type { DeliveredSurvey, SurveyPageTarget } from "../src/types";
let browser: Window;
let runtimes: WebSurveyRuntime[];
beforeEach(async () => {
  browser = new Window({ url: "https://app.example.com/pricing" });
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    HTMLElement: browser.HTMLElement,
    HTMLInputElement: browser.HTMLInputElement,
    HTMLTextAreaElement: browser.HTMLTextAreaElement,
  }))
    vi.stubGlobal(key, value);
  await browser.happyDOM.waitUntilComplete();
  runtimes = [];
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
});
afterEach(async () => {
  for (const runtime of runtimes) runtime.destroy();
  vi.useRealTimers();
  await browser.happyDOM.close();
  vi.unstubAllGlobals();
});
function item(
  id = "feedback",
  priority = 0,
  page?: SurveyPageTarget,
  delay = 0,
): DeliveredSurvey {
  return {
    delivery: {
      environment_id: 1,
      display_mode: "popover",
      priority,
      trigger: { type: "page_load", delay_seconds: delay, page },
    },
    reason: "ALL_USERS",
    survey: {
      version: 2,
      publication_id: `publication-${id}`,
      publication_version: 1,
      survey: { id, title: "Feedback", description: "" },
      appearance: {
        accent_color: "#f97316",
        background_color: "#ffffff",
        font_family: "sans",
        button_shape: "rounded",
      },
      questions: [
        {
          id: "answer",
          type: "text",
          title: "Feedback?",
          required: false,
          settings: { version: 1 },
        },
      ],
    },
  };
}
function setup(items: DeliveredSurvey[]) {
  const listeners = new Set<() => void>();
  const submit = vi.fn().mockResolvedValue(undefined),
    get = vi.fn().mockResolvedValue(items);
  const client = {
    getSurveyDeliveries: get,
    submitPublicSurveyResponse: submit,
    onSurveyContextChange: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  } as unknown as FujiFlagClient;
  const runtime = new WebSurveyRuntime(client);
  runtimes.push(runtime);
  return { runtime, get, submit, listeners };
}
const overlay = () =>
  browser.document.querySelector<TestElement>("[data-fujiflag-survey-popover]");
const overlaySurface = () =>
  overlay()!.querySelector<TestElement>("[data-fujiflag-survey-surface]")!;
const overlayForm = () => overlaySurface().shadowRoot!.querySelector<TestForm>("form")!;
const tick = (ms = 250) => vi.advanceTimersByTime(ms);
it.each([
  { scenario: "default message", message: undefined },
  { scenario: "custom message", message: "Thank you for your interest.\nFeedback is now closed." },
])("replaces an in-progress form after closure ($scenario)", async ({ message }) => {
  const state = setup([item()]);
  state.submit.mockRejectedValue(new PublicSurveyRequestError(410, undefined, message));
  await state.runtime.loadSurveys({ autoDisplay: true });
  const form = overlayForm();
  form.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  await Promise.resolve(); await Promise.resolve();
  expect(form.textContent).toContain("This survey is closed");
  expect(form.querySelector("p")?.textContent).toBe(message ?? "The response limit has been reached. Thank you for your interest.");
  expect(form.querySelector('button[type="submit"]')).toBeNull();
  expect(form.querySelector("[data-fujiflag-close]")).not.toBeNull();
  expect(browser.localStorage.length).toBe(0);
});
it("matches paths, URLs, prefixes and explicit query conditions", () => {
  const page = (
    url: string,
    match: "exact" | "starts_with" = "exact",
  ): SurveyPageTarget => ({ type: "specific", url, match });
  expect(matchesSurveyPage(undefined, browser.location.href)).toBe(true);
  expect(
    matchesSurveyPage(
      page("/pricing"),
      "https://other.example/pricing?ref=test#section",
    ),
  ).toBe(true);
  expect(
    matchesSurveyPage(
      page("https://app.example.com/pricing"),
      browser.location.href,
    ),
  ).toBe(true);
  expect(
    matchesSurveyPage(
      page("https://other.example/pricing"),
      browser.location.href,
    ),
  ).toBe(false);
  expect(
    matchesSurveyPage(
      page("/account", "starts_with"),
      "https://app.example.com/account/settings",
    ),
  ).toBe(true);
  expect(
    matchesSurveyPage(
      page("/pricing?plan=pro"),
      "https://app.example.com/pricing?plan=free",
    ),
  ).toBe(false);
  expect(
    matchesSurveyPage(page("javascript:alert(1)"), browser.location.href),
  ).toBe(false);
  expect(
    matchesSurveyPage(page("//app.example.com/pricing"), browser.location.href),
  ).toBe(false);
});
it("matches regex paths and full URLs with queries, ignoring fragments", () => {
  const path: SurveyPageTarget = {
    type: "specific",
    match: "regex",
    url: "^/pricing/(team|enterprise)\\?plan=pro$",
  };
  expect(matchesSurveyPage(path, "https://app.example.com/pricing/team?plan=pro#details")).toBe(true);
  expect(matchesSurveyPage(path, "https://app.example.com/pricing/team?plan=free")).toBe(false);
  const fullUrl: SurveyPageTarget = {
    type: "specific",
    match: "regex",
    url: "^https://app\\.example\\.com/pricing(?:[/?]|$)",
  };
  expect(matchesSurveyPage(fullUrl, "https://app.example.com/pricing?plan=pro")).toBe(true);
  expect(matchesSurveyPage(fullUrl, "https://other.example.com/pricing")).toBe(false);
  expect(matchesSurveyPage({ ...path, url: "[" }, browser.location.href)).toBe(false);
  expect(matchesSurveyPage({ ...path, url: "^(?=/pricing)" }, browser.location.href)).toBe(false);
  expect(matchesSurveyPage({ ...path, url: ".*" }, "file:///pricing")).toBe(false);
});
it("is opt-in and preserves explicit display", async () => {
  const { runtime } = setup([item()]);
  await runtime.loadSurveys();
  tick(10000);
  expect(overlay()).toBeNull();
  runtime.openSurvey("feedback");
  expect(overlay()).not.toBeNull();
  expect(overlayForm().getAttribute("aria-modal")).toBe(
    "false",
  );
});
it("filters page matches before priority and keeps popovers nonblocking", async () => {
  const button = browser.document.createElement("button");
  browser.document.body.append(button);
  button.focus();
  const { runtime } = setup([
    item("wrong", 99, { type: "specific", match: "exact", url: "/checkout" }),
    item("lower", 1),
    item("winner", 10, { type: "specific", match: "regex", url: "^/pricing$" }),
  ]);
  await runtime.loadSurveys({ autoDisplay: true });
  expect(overlay()!.getAttribute("data-fujiflag-survey-popover")).toBe(
    "winner",
  );
  expect(
    browser.document.querySelectorAll("[data-fujiflag-survey-modal]"),
  ).toHaveLength(1);
  expect(browser.document.activeElement).toBe(button);
  expect(overlay()!.style.pointerEvents).toBe("none");
  expect(
    overlaySurface().style.pointerEvents,
  ).toBe("auto");
});
it("restarts delays on SPA navigation and cancels display after leaving", async () => {
  const { runtime } = setup([
    item("timed", 0, { type: "specific", match: "exact", url: "/checkout" }, 2),
  ]);
  await runtime.loadSurveys({ autoDisplay: true });
  tick(3000);
  expect(overlay()).toBeNull();
  browser.history.pushState({}, "", "/checkout");
  tick();
  tick(1000);
  browser.history.pushState({}, "", "/pricing");
  tick(3000);
  expect(overlay()).toBeNull();
  browser.history.pushState({}, "", "/checkout");
  tick();
  tick(1750);
  expect(overlay()).toBeNull();
  tick(250);
  expect(overlay()).not.toBeNull();
  browser.history.replaceState({}, "", "/pricing");
  tick();
  expect(overlay()).toBeNull();
});
it("remembers dismissals across runtime remounts within a session", async () => {
  const first = setup([item()]);
  await first.runtime.loadSurveys({ autoDisplay: true });
  overlayForm().querySelector<TestButton>("[data-fujiflag-close]")!.click();
  tick(5000);
  expect(overlay()).toBeNull();
  first.runtime.destroy();
  const second = setup([item()]);
  await second.runtime.loadSurveys({ autoDisplay: true });
  tick();
  expect(overlay()).toBeNull();
});
it("persists only successful completion across sessions", async () => {
  const first = setup([item()]);
  first.submit.mockRejectedValueOnce(new Error("offline"));
  await first.runtime.loadSurveys({ autoDisplay: true });
  const form = overlayForm();
  form.dispatchEvent(
    new browser.Event("submit", { bubbles: true, cancelable: true }),
  );
  await Promise.resolve();
  await Promise.resolve();
  expect(browser.localStorage.length).toBe(0);
  form.dispatchEvent(
    new browser.Event("submit", { bubbles: true, cancelable: true }),
  );
  await Promise.resolve();
  await Promise.resolve();
  expect(browser.localStorage.length).toBe(1);
  first.runtime.destroy();
  browser.sessionStorage.clear();
  const second = setup([item()]);
  await second.runtime.loadSurveys({ autoDisplay: true });
  tick(1000);
  expect(overlay()).toBeNull();
});
it("does not replace another survey and destroys watchers and late loads", async () => {
  const manual = setup([item("manual")]);
  await manual.runtime.loadSurveys();
  manual.runtime.openSurvey("manual");
  const automatic = setup([item("automatic")]);
  await automatic.runtime.loadSurveys({ autoDisplay: true });
  tick(1000);
  expect(overlay()!.getAttribute("data-fujiflag-survey-popover")).toBe(
    "manual",
  );
  automatic.runtime.destroy();
  manual.runtime.destroy();
  expect(vi.getTimerCount()).toBe(0);
  let resolve!: (items: DeliveredSurvey[]) => void;
  const late = setup([]);
  late.get.mockReturnValue(
    new Promise<DeliveredSurvey[]>((done) => {
      resolve = done;
    }),
  );
  const pending = late.runtime.loadSurveys({ autoDisplay: true });
  late.runtime.destroy();
  resolve([item()]);
  await pending;
  tick(1000);
  expect(overlay()).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});
it("cancels pending display on SDK context changes", async () => {
  const state = setup([item("delayed", 0, undefined, 5)]);
  await state.runtime.loadSurveys({ autoDisplay: true });
  tick(1000);
  state.get.mockResolvedValue([]);
  for (const callback of state.listeners) callback();
  await Promise.resolve();
  await Promise.resolve();
  tick(10000);
  expect(overlay()).toBeNull();
  state.runtime.destroy();
  expect(state.listeners.size).toBe(0);
});

it("ignores the old audience when context changes before the first load completes", async () => {
  let resolve!: (items: DeliveredSurvey[]) => void;
  const state = setup([]);
  state.get
    .mockReturnValueOnce(
      new Promise<DeliveredSurvey[]>((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValue([]);
  const first = state.runtime.loadSurveys({ autoDisplay: true });
  for (const callback of state.listeners) callback();
  await Promise.resolve();
  await Promise.resolve();
  resolve([item("old-user")]);
  await first;
  tick(1000);
  expect(overlay()).toBeNull();
});

it("waits for visible pages and falls back safely when browser storage is blocked", async () => {
  let visible = false;
  Object.defineProperty(browser.document, "visibilityState", {
    configurable: true,
    get: () => (visible ? "visible" : "hidden"),
  });
  Object.defineProperty(browser, "localStorage", {
    configurable: true,
    get: () => {
      throw new Error("blocked");
    },
  });
  Object.defineProperty(browser, "sessionStorage", {
    configurable: true,
    get: () => {
      throw new Error("blocked");
    },
  });
  const first = setup([item()]);
  await first.runtime.loadSurveys({ autoDisplay: true });
  tick(1000);
  expect(overlay()).toBeNull();
  visible = true;
  tick();
  expect(overlay()).not.toBeNull();
  first.runtime.destroy();
  const second = setup([item()]);
  await second.runtime.loadSurveys({ autoDisplay: true });
  tick(1000);
  expect(overlay()).toBeNull();
});

it("remembers a successful submission that completes after the host unmounts", async () => {
  const state = setup([item()]);
  let resolve!: () => void;
  state.submit.mockReturnValue(new Promise<void>((done) => { resolve = done; }));
  await state.runtime.loadSurveys({ autoDisplay: true });
  overlayForm().dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  state.runtime.destroy(); resolve();
  await Promise.resolve(); await Promise.resolve();
  expect(browser.localStorage.length).toBe(1);
  browser.sessionStorage.clear();
  const next = setup([item()]); await next.runtime.loadSurveys({ autoDisplay: true }); tick(1000);
  expect(overlay()).toBeNull();
});
