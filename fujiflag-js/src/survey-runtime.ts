import type { FujiFlagClient } from "./client";
import { AutomaticSurveyDelivery, matchesSurveyPage, recordSurveyCompletion } from "./survey-delivery-runtime";
import { escapeSurveySelector, SurveyRenderer, surveyOverlayWidths } from "./survey-renderer";
import type { DeliveredSurvey } from "./types";

export type SurveyRuntimeOptions = { mountInline?: boolean; autoDisplay?: boolean; onError?: (error: Error) => void };

const overlayLeases = new WeakMap<Document, () => void>();

/**
 * A small dependency-free browser runtime for delivered surveys. It deliberately
 * has no import-time DOM access, so applications can import the SDK during SSR.
 */
export class WebSurveyRuntime {
  private deliveries = new Map<string, DeliveredSurvey>();
  private cleanups = new Set<() => void>();
  private inlineCleanups = new Map<HTMLElement, () => void>();
  private modalCleanups = new Map<HTMLElement, () => void>();

  private automatic?: AutomaticSurveyDelivery;
  private unsubscribeContext?: () => void;
  private options: SurveyRuntimeOptions = {};
  private loadSequence = 0;

  constructor(private client: FujiFlagClient) {}

  async loadSurveys(options: SurveyRuntimeOptions = {}): Promise<DeliveredSurvey[]> {
    const sequence = ++this.loadSequence;
    this.options = { ...this.options, ...options };
    if (this.options.autoDisplay) {
      if (!this.unsubscribeContext && typeof this.client.onSurveyContextChange === "function") {
        this.unsubscribeContext = this.client.onSurveyContextChange(() => {
          ++this.loadSequence;
          this.automatic?.stop();
          this.deliveries.clear();
          void this.loadSurveys().catch((error: unknown) => this.options.onError?.(error instanceof Error ? error : new Error("Could not refresh survey delivery")));
        });
      }
    } else {
      this.automatic?.stop();
      this.automatic = undefined;
      this.unsubscribeContext?.();
      this.unsubscribeContext = undefined;
    }
    const deliveries = await this.client.getSurveyDeliveries();
    if (sequence !== this.loadSequence) return [];

    this.deliveries = new Map(
      deliveries.map((delivery) => [delivery.survey.survey.id, delivery]),
    );
    if (this.options.autoDisplay) {
      const document = this.requireDocument();
      this.automatic ??= new AutomaticSurveyDelivery(document.defaultView!, (id) => this.openSurvey(id, true), (id) => this.closeSurvey(id), () => overlayLeases.has(document));
      this.automatic.update(deliveries);
    }
    if (this.options.mountInline) {
      const document = this.requireDocument();
      for (const delivery of deliveries) {
        if (delivery.delivery.display_mode !== "inline" || !matchesSurveyPage(delivery.delivery.trigger?.page, document.defaultView!.location.href)) continue;
        const target = document.querySelector(
          `[data-fujiflag-survey="${escapeSurveySelector(delivery.survey.survey.id)}"]`,
        );
        // A mounted form owns the publication it rendered. Eligibility refreshes
        // may update future mounts, but must not replace an in-progress form.
        if (target instanceof HTMLElement && !this.inlineCleanups.has(target)) {
          this.mountSurvey(delivery.survey.survey.id, target);
        }
      }
    }
    return deliveries;
  }

  mountSurvey(id: string, target: HTMLElement): HTMLElement {
    const delivery = this.deliveries.get(id);
    if (!delivery) throw new Error(`Survey delivery not loaded: ${id}`);
    if (!matchesSurveyPage(delivery.delivery.trigger?.page, this.requireDocument().defaultView!.location.href)) throw new Error(`Survey is not available on this page: ${id}`);
    this.inlineCleanups.get(target)?.();
    const { host, form, destroy } = this.renderDelivery(delivery);
    target.replaceChildren(host);
    const cleanup = () => {
      destroy();
      this.inlineCleanups.delete(target);
      this.cleanups.delete(cleanup);
    };
    this.inlineCleanups.set(target, cleanup);
    this.cleanups.add(cleanup);
    return form;
  }

  openSurvey(id: string, automatic = false): void {
    const delivery = this.deliveries.get(id);
    if (!delivery) throw new Error(`Survey delivery not loaded: ${id}`);
    if (delivery.delivery.display_mode !== "modal" && delivery.delivery.display_mode !== "popover") {
      throw new Error(`Survey is not configured for modal or popover delivery: ${id}`);
    }
    const document = this.requireDocument();
    if (!matchesSurveyPage(delivery.delivery.trigger?.page, document.defaultView!.location.href)) throw new Error(`Survey is not available on this page: ${id}`);
    const popover = delivery.delivery.display_mode === "popover";
    overlayLeases.get(document)?.();
    const backdrop = document.createElement("div");
    backdrop.setAttribute("data-fujiflag-survey-modal", id);
    if (popover) backdrop.setAttribute("data-fujiflag-survey-popover", id);
    Object.assign(backdrop.style, {
      position: "fixed", inset: "0", zIndex: "2147483647", display: "grid",
      placeItems: "center", background: "rgb(0 0 0 / 35%)", padding: "16px",
    });
    let close = () => {};
    const { host, form: dialog, destroy } = this.renderDelivery(delivery, true);
    const mode = popover ? "popover" : "modal";
    Object.assign(host.style, {
      width: `min(100%, ${surveyOverlayWidths[mode]}px)`,
      maxHeight: popover ? "min(640px, calc(100dvh - 32px))" : "calc(100dvh - 32px)",
      overflow: "auto",
      boxShadow: "0 20px 25px -5px rgb(0 0 0 / .12), 0 8px 10px -6px rgb(0 0 0 / .12)",
      border: "1px solid #e5e7eb",
      pointerEvents: "auto",
    });
    if (popover) {
      Object.assign(backdrop.style, {
        pointerEvents: "none",
        placeItems: `end ${delivery.delivery.trigger?.position === "bottom_left" ? "start" : "end"}`,
        background: "transparent",
      });
      dialog.setAttribute("aria-modal", "false");
    }
    backdrop.append(host);
    document.body.append(backdrop);
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const closeButton = dialog.querySelector<HTMLButtonElement>("[data-fujiflag-close]");
    const focusableElements = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0);
    const onKeydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (popover || event.key !== "Tab") return;
      const focusable = focusableElements();
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && host.shadowRoot?.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && host.shadowRoot?.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const cleanup = () => {
      host.removeEventListener("keydown", onKeydown);
      closeButton?.removeEventListener("click", cleanup);
      const restoreFocus = !automatic || host.contains(document.activeElement);
      destroy();
      backdrop.remove();
      this.modalCleanups.delete(backdrop);
      this.cleanups.delete(cleanup);
      if (overlayLeases.get(document) === cleanup) overlayLeases.delete(document);
      this.automatic?.closed(id);
      if (previousFocus?.isConnected && restoreFocus) previousFocus.focus();
    };
    close = cleanup;
    dialog.tabIndex = -1;
    host.addEventListener("keydown", onKeydown);
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) close();
    });
    closeButton?.addEventListener("click", close);
    if (!automatic || !popover) (closeButton ?? dialog).focus();
    this.modalCleanups.set(backdrop, cleanup);
    this.cleanups.add(cleanup);
    overlayLeases.set(document, cleanup);
  }

  closeSurvey(id?: string): void {
    const document = this.requireDocument();
    const selector = id
      ? `[data-fujiflag-survey-modal="${escapeSurveySelector(id)}"]`
      : "[data-fujiflag-survey-modal]";
    document.querySelectorAll<HTMLElement>(selector).forEach((backdrop) => {
      const cleanup = this.modalCleanups.get(backdrop);
      if (cleanup) cleanup();
      else backdrop.remove();
    });
  }

  destroy(): void {
    ++this.loadSequence;
    this.unsubscribeContext?.();
    this.unsubscribeContext = undefined;
    this.automatic?.stop();
    this.automatic = undefined;
    for (const cleanup of [...this.cleanups]) cleanup();
    this.cleanups.clear();
    this.inlineCleanups.clear();
    this.modalCleanups.clear();
    this.deliveries.clear();
  }

  private renderDelivery(delivery: DeliveredSurvey, overlay = false) {
    const document = this.requireDocument();
    return new SurveyRenderer(document).render(delivery.survey, {
      overlay,
      onSubmit: async (answers) => {
        await this.client.submitPublicSurveyResponse(delivery.survey, answers);
        recordSurveyCompletion(document.defaultView!, delivery);
      },
    });
  }

  private requireDocument(): Document {
    if (typeof document === "undefined") throw new Error("The survey runtime requires a browser document");
    return document;
  }

}
