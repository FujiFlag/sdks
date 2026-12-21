import { RE2JS } from "re2js";
import type { DeliveredSurvey, SurveyPageTarget } from "./types";

const surveyPagePatterns = new WeakMap<
  SurveyPageTarget,
  { source: string; expression: RE2JS | null }
>();

function compileSurveyPagePattern(page: Extract<SurveyPageTarget, { type: "specific" }>) {
  const source = page.url.trim();
  const cached = surveyPagePatterns.get(page);
  if (cached?.source === source) return cached.expression;
  let expression: RE2JS | null = null;
  try {
    if (source && source.length <= 2048) expression = RE2JS.compile(source);
  } catch {
    // An invalid pattern must never make the survey eligible.
  }
  surveyPagePatterns.set(page, { source, expression });
  return expression;
}

/** Page targeting is local to SDK delivery; public links are unaffected. */
export function matchesSurveyPage(
  page: SurveyPageTarget | undefined,
  href: string,
): boolean {
  if (!page || page.type === "all") return true;
  if (
    page.type !== "specific" ||
    !page.url ||
    !["exact", "starts_with", "regex"].includes(page.match)
  )
    return false;
  try {
    const current = new URL(href);
    if (page.match === "regex") {
      if (!["http:", "https:"].includes(current.protocol)) return false;
      const expression = compileSurveyPagePattern(page);
      if (!expression) return false;
      const path = current.pathname + current.search;
      return expression.test(path) || expression.test(current.origin + path);
    }
    const hasQuery = page.url.includes("?");
    let actual: string;
    let expected: string;
    if (page.url.startsWith("/") && !page.url.startsWith("//")) {
      actual = current.pathname + (hasQuery ? current.search : "");
      expected = page.url;
    } else {
      const target = new URL(page.url);
      if (
        !["http:", "https:"].includes(target.protocol) ||
        target.username ||
        target.password ||
        target.hash
      )
        return false;
      actual =
        current.origin + current.pathname + (hasQuery ? current.search : "");
      expected =
        target.origin + target.pathname + (hasQuery ? target.search : "");
    }
    return page.match === "exact"
      ? actual === expected
      : actual.startsWith(expected);
  } catch {
    return false;
  }
}

const memory = new WeakMap<Window, Set<string>>();
function remembered(
  window: Window,
  kind: "session" | "completed",
  key: string,
  write = false,
): boolean {
  const name = `fujiflag:survey:v1:${kind}:${key}`;
  let fallback = memory.get(window);
  if (!fallback) {
    fallback = new Set();
    memory.set(window, fallback);
  }
  if (write) fallback.add(name);
  try {
    const storage =
      kind === "session" ? window.sessionStorage : window.localStorage;
    if (write) storage.setItem(name, "1");
    return storage.getItem(name) === "1";
  } catch {
    return fallback.has(name);
  }
}
const storageKey = (item: DeliveredSurvey) =>
  `${item.delivery.environment_id}:${item.survey.survey.id}`;

export function recordSurveyCompletion(
  window: Window,
  item: DeliveredSurvey,
): void {
  remembered(window, "completed", storageKey(item), true);
}

/** One opt-in watcher handles ordinary navigation and SPA history changes. */
export class AutomaticSurveyDelivery {
  private deliveries: DeliveredSurvey[] = [];
  private poll?: ReturnType<typeof setInterval>;
  private href = "";
  private enteredAt = 0;
  private pageShown = false;
  private active?: string;

  constructor(
    private window: Window,
    private open: (id: string) => void,
    private close: (id: string) => void,
    private isOpen: () => boolean,
  ) {}

  update(deliveries: DeliveredSurvey[]): void {
    this.deliveries = deliveries;
    if (!this.poll) this.poll = setInterval(() => this.tick(), 250);
    this.tick();
  }

  closed(id: string): void {
    if (this.active === id) this.active = undefined;
  }

  stop(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = undefined;
    this.deliveries = [];
    if (this.active) this.close(this.active);
    this.active = undefined;
    this.href = "";
    this.pageShown = false;
  }

  private tick(): void {
    const href = this.window.location.href;
    if (href !== this.href) {
      this.href = href;
      this.enteredAt = Date.now();
      this.pageShown = Boolean(this.active);
    }
    if (this.active) {
      const current = this.deliveries.find(
        (item) => item.survey.survey.id === this.active,
      );
      if (
        !current ||
        !matchesSurveyPage(current.delivery.trigger?.page, href)
      ) {
        this.close(this.active);
        this.active = undefined;
        this.pageShown = false;
      } else return;
    }
    if (
      this.pageShown ||
      this.isOpen() ||
      this.window.document.visibilityState === "hidden" ||
      this.window.document.readyState === "loading"
    )
      return;
    const ready = this.deliveries
      .filter((item) => {
        const trigger = item.delivery.trigger;
        const delay = trigger?.delay_seconds ?? 0;
        return (
          trigger?.type === "page_load" &&
          ["modal", "popover"].includes(item.delivery.display_mode) &&
          Number.isInteger(delay) &&
          delay >= 0 &&
          delay <= 300 &&
          Date.now() - this.enteredAt >= delay * 1000 &&
          matchesSurveyPage(trigger.page, href) &&
          !remembered(this.window, "session", storageKey(item)) &&
          !remembered(this.window, "completed", storageKey(item))
        );
      })
      .sort((a, b) => b.delivery.priority - a.delivery.priority);
    const item = ready[0];
    if (!item) return;
    this.open(item.survey.survey.id);
    this.active = item.survey.survey.id;
    this.pageShown = true;
    remembered(this.window, "session", storageKey(item), true);
  }
}
