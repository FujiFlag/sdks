import { addressFields, groupSurveyQuestions, isContactQuestion } from "./contact-information";
import { getLogicStatementReference, getLogicRules, activeFollowUps, getVisibleQuestions, cleanSurveyAnswers } from "./survey-logic";
import { isImageSource } from "./survey-images";
import { PublicSurveyRequestError } from "./survey-error";
import { hasMissingRequiredAnswer, getQuestionAnswerError, getSurveyPage, getSurveyProgress, singleLineTextMaxLength } from "./survey-presentation";
import { surveyStyles } from "./survey-styles";
import type { PublicSurvey, SurveyAppearance, SurveyResponseAnswer } from "./types";

type SurveyRenderData = Pick<PublicSurvey, "survey" | "appearance" | "questions">;

interface SurveyRenderOptions {
  overlay?: boolean;
  preview?: boolean;
  onSubmit: (answers: SurveyResponseAnswer[]) => Promise<void>;
}

interface SurveyView {
  host: HTMLDivElement;
  form: HTMLFormElement;
  updateAppearance: (appearance: SurveyAppearance) => void;
  destroy: () => void;
}

export const surveyOverlayWidths = { modal: 512, popover: 380 };

export class SurveyRenderer {
  constructor(private readonly document: Document) {}

  render(data: SurveyRenderData, { overlay, preview, onSubmit }: SurveyRenderOptions): SurveyView {
    const survey = { ...data };
    const document = this.document;
    const host = document.createElement("div");
    host.dataset.fujiflagSurveySurface = "";
    Object.assign(host.style, {
      all: "initial",
      display: "block",
      minWidth: "0",
      boxSizing: "border-box",
      borderRadius: "16px",
      containerType: "inline-size",
      containerName: "fujiflag-surface",
    });
    const shadow = host.attachShadow({ mode: "open" });
    const stylesheet = document.createElement("style");
    const root = document.createElement("form");
    root.noValidate = true;
    root.setAttribute("data-fujiflag-survey", survey.survey.id);
    if (overlay) {
      root.setAttribute("role", "dialog");
      root.setAttribute("aria-modal", "true");
      root.setAttribute("aria-label", survey.survey.title);
    }
    root.className = "ff-survey";
    if (overlay) {
      const close = document.createElement("button");
      close.type = "button";
      close.setAttribute("aria-label", "Close survey");
      close.setAttribute("data-fujiflag-close", "");
      close.className = "ff-survey-close";
      // Static path from the existing AnimateIcons X component (MIT).
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const cross = document.createElementNS(icon.namespaceURI, "path");
      for (const [key, value] of Object.entries({
        width: "16", height: "16", viewBox: "0 0 24 24", fill: "none",
        stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round",
        "aria-hidden": "true",
      })) icon.setAttribute(key, value);
      cross.setAttribute("d", "M18 6 6 18 M6 6l12 12");
      icon.append(cross);
      close.append(icon);
      root.append(close);
    }
    const renderCompanyBrand = (target: HTMLElement, centered = false) => {
      target.querySelector("[data-company-brand]")?.remove();
      if (survey.appearance.show_branding === false) return;
      const name = survey.appearance.company_name;
      const logo = survey.appearance.company_logo_url;
      if (!name && !logo) return;
      const brand = document.createElement("div");
      brand.dataset.companyBrand = "";
      Object.assign(brand.style, { display: "flex", alignItems: "center", justifyContent: centered ? "center" : "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" });
      if (logo && (/^https:\/\//.test(logo) || /^data:image\/(png|jpeg|webp);base64,/.test(logo))) {
        const image = document.createElement("img");
        image.src = logo;
        image.alt = name ? `${name} logo` : "Company logo";
        image.referrerPolicy = "no-referrer";
        Object.assign(image.style, { maxHeight: "48px", maxWidth: "160px", objectFit: "contain" });
        image.addEventListener("error", () => image.remove());
        brand.append(image);
      }
      if (name) {
        const company = document.createElement("span");
        company.textContent = name;
        company.style.fontWeight = "600";
        company.style.overflowWrap = "anywhere";
        company.style.minWidth = "0";
        brand.append(company);
      }
      target.prepend(brand);
    };
    const header = document.createElement("header");
    header.className = "ff-survey-header";
    const title = document.createElement("h2");
    title.textContent = survey.survey.title || "Untitled survey";
    title.tabIndex = -1;
    header.append(title);
    if (survey.survey.description) {
      const description = document.createElement("p");
      description.textContent = survey.survey.description;
      header.append(description);
    }
    root.append(header);
    const progressStrip = document.createElement("div");
    let showProgress = false;
    progressStrip.setAttribute("data-fujiflag-survey-progress", "");
    // Custom presentation inspired by UIArc's rounded, smoothly filled progress.
    Object.assign(progressStrip.style, { position: "sticky", top: "0", zIndex: "20", padding: "10px 12px", marginBottom: "24px", border: "1px solid #e5e5e5", borderRadius: "12px", background: "#f5f5f5", boxShadow: "0 2px 8px -4px rgba(0,0,0,0.12)", color: "#374151" });
    const progressRow = document.createElement("div");
    Object.assign(progressRow.style, { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "8px", fontSize: "12px", lineHeight: "16px", fontVariantNumeric: "tabular-nums" });
    progressRow.setAttribute("aria-live", "polite");
    const pageLabel = document.createElement("p");
    Object.assign(pageLabel.style, { flexShrink: "0", color: "#6b7280", margin: "0" });
    const progressLabel = document.createElement("p");
    Object.assign(progressLabel.style, { minWidth: "0", fontWeight: "600", margin: "0" });
    const progress = document.createElement("div");
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", String(Math.max(1, survey.questions.length)));
    progress.setAttribute("aria-valuenow", "0");
    progress.setAttribute("aria-label", "Survey progress");
    Object.assign(progress.style, { width: "100%", height: "6px", overflow: "hidden", borderRadius: "9999px", background: "rgba(0,0,0,0.06)", boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.03)" });
    const progressFill = document.createElement("div");
    progressFill.setAttribute("data-fujiflag-progress-fill", "");
    progressFill.setAttribute("aria-hidden", "true");
    Object.assign(progressFill.style, { height: "100%", width: "100%", transform: "translateX(-100%)", borderRadius: "inherit", background: "var(--survey-accent)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25)" });
    progress.append(progressFill);
    progressRow.append(progressLabel, pageLabel);
    progressStrip.append(progressRow, progress);
    const contactSection = document.createElement("section");
    contactSection.setAttribute("aria-label", "Contact information");
    Object.assign(contactSection.style, { borderBottom: "1px solid #e5e7eb", paddingBottom: "16px", marginBottom: "16px" });
    const contactHeading = document.createElement("h3"); contactHeading.textContent = "Contact information"; Object.assign(contactHeading.style, { fontSize: "inherit", margin: "0 0 8px" });
    const contactGrid = document.createElement("div"); contactGrid.className = "ff-survey-contact-grid";
    contactSection.append(contactHeading, contactGrid);
    root.append(contactSection);
    const questionRows = new Map<string, HTMLDivElement>();
    const fields = groupSurveyQuestions(survey.questions).map((question) => {
      const field = this.renderQuestion(question, survey);
      if (isContactQuestion(question)) {
        if (question.type === "address") field.dataset.contactAddress = "true";
        contactGrid.append(field);
      } else {
        const row = document.createElement("div");
        row.className = "ff-survey-question-row";
        row.append(field);
        questionRows.set(question.id, row);
        root.append(row);
      }
      return field;
    });
    const fieldErrors = new Map<string, HTMLParagraphElement>();
    const questionErrorPrefix = `ff-survey-question-${Math.random().toString(36).slice(2)}`;
    for (const field of fields) {
      const message = document.createElement("p");
      message.dataset.questionError = "true";
      message.id = `${questionErrorPrefix}-${field.dataset.questionId}`;
      message.setAttribute("role", "alert");
      message.hidden = true;
      Object.assign(message.style, { color: "#b91c1c", fontSize: "14px", marginTop: "8px" });
      field.append(message);
      fieldErrors.set(field.dataset.questionId!, message);
    }
    const error = document.createElement("p");
    error.setAttribute("aria-live", "polite");
    error.style.color = "#b91c1c";
    const navigation = document.createElement("div");
    navigation.className = "ff-survey-actions";
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = "Back";
    back.className = "ff-survey-secondary";
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "ff-survey-submit";
    navigation.append(back, submit);
    const requiredSummary = document.createElement("p");
    requiredSummary.dataset.surveyRequiredError = "true";
    requiredSummary.id = `ff-survey-required-${Math.random().toString(36).slice(2)}`;
    requiredSummary.setAttribute("role", "alert");
    requiredSummary.hidden = true;
    Object.assign(requiredSummary.style, { color: "#b91c1c", fontSize: "14px", textAlign: "right", margin: "8px 0 0" });
    const empty = document.createElement("p");
    empty.className = "ff-survey-empty";
    empty.textContent = "Add questions in Build to try your survey here.";
    empty.hidden = !preview || survey.questions.length > 0;
    root.append(empty, error, navigation, requiredSummary, this.renderBranding());
    let page = 0;
    let completed = false;
    let submitting = false;
    let confirmation: HTMLElement | undefined;
    const validatedQuestions = new Set<string>();
    const answerMap = () => {
      const values: Record<string, unknown> = {};
      for (const answer of this.collectAnswers(root, survey)) values[answer.question_id] = answer.value;
      return values;
    };
    const updateValidation = (values: Record<string, unknown>, active: SurveyRenderData["questions"]) => {
      const activeIDs = new Set(active.map((question) => question.id));
      for (const question of survey.questions) {
        const message = validatedQuestions.has(question.id) && activeIDs.has(question.id) ? getQuestionAnswerError(question, values[question.id]) : undefined;
        const fieldError = fieldErrors.get(question.id)!;
        fieldError.textContent = message ?? "";
        fieldError.hidden = !message;
        const field = fields.find((field) => field.dataset.questionId === question.id)!;
        field.setAttribute("aria-invalid", String(Boolean(message)));
        if (message) field.setAttribute("aria-describedby", fieldError.id);
        else field.removeAttribute("aria-describedby");
      }
      const missing = active.some((question) => validatedQuestions.has(question.id) && hasMissingRequiredAnswer(question, values[question.id]));
      requiredSummary.textContent = missing ? "Some required questions are left unanswered." : "";
      requiredSummary.hidden = !missing;
      if (missing) submit.setAttribute("aria-describedby", requiredSummary.id);
      else submit.removeAttribute("aria-describedby");
    };
    const clearSkippedField = (field: HTMLFieldSetElement) => {
      field.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea").forEach((input) => {
        if (input instanceof HTMLInputElement && (input.type === "checkbox" || input.type === "radio")) input.checked = false;
        else if (input instanceof HTMLInputElement && input.type === "range") { input.value = input.min; input.dataset.answered = "false"; input.style.setProperty("--ff-range-fill", "0%"); const output = field.querySelector("output"); if (output) output.textContent = "Choose a value"; }
        else input.value = "";
        if (input.dataset.logicFollowUp) { input.dataset.active = "false"; input.disabled = true; }
      });
      field.querySelectorAll<HTMLElement>(".ff-survey-image-choice").forEach((card) => { card.dataset.selected = "false"; card.style.borderColor = "#d1d5db"; });
      field.querySelectorAll<HTMLElement>("[data-logic-rule]").forEach((element) => { element.hidden = true; });
      field.dispatchEvent(new document.defaultView!.Event("fujiflag:reset-question"));
      if (survey.questions.find((question) => question.id === field.dataset.questionId)?.type === "star_rating") field.querySelectorAll("label").forEach((label) => { label.style.color = "#9ca3af"; });
    };
    const updateProgress = () => {
      if (completed) return;
      const values = answerMap();
      const active = getVisibleQuestions(survey.questions, values);
      const activeIDs = new Set(active.map((question) => question.id));
      fields.forEach((field) => { if (!activeIDs.has(field.dataset.questionId!)) clearSkippedField(field); });
      const regular = active.filter((question) => !isContactQuestion(question));
      const layout = getSurveyPage(regular.length, survey.appearance, page); page = layout.page;
      contactSection.hidden = page !== 0 || !active.some(isContactQuestion);
      progressStrip.hidden = !showProgress || regular.length === 0;
      fields.forEach((field) => {
        const question = active.find((question) => question.id === field.dataset.questionId);
        const index = regular.findIndex((question) => question.id === field.dataset.questionId);
        const visible = question && isContactQuestion(question) ? page === 0 : index >= layout.start && index < layout.end;
        field.hidden = !visible;
        field.disabled = !visible;
        const row = questionRows.get(field.dataset.questionId!);
        if (row) {
          row.hidden = !visible;
          row.dataset.afterContact = String(!contactSection.hidden && index === 0);
        }
      });
      back.hidden = page === 0;
      pageLabel.hidden = survey.appearance.presentation_mode !== "paged";
      pageLabel.textContent = `Page ${page + 1} of ${layout.totalPages}`;
      submit.disabled = submitting || !empty.hidden;
      submit.textContent = page < layout.totalPages - 1 ? "Next" : "Submit response";
      const state = getSurveyProgress(regular, values);
      progress.setAttribute("aria-valuenow", String(state.answered));
      progress.setAttribute("aria-valuemax", String(Math.max(1, state.total)));
      const percentage = state.answered / Math.max(1, state.total) * 100;
      progress.setAttribute("aria-valuetext", `${state.answered} of ${state.total} answered`);
      progressFill.style.transform = `translateX(${percentage - 100}%)`;
      progressLabel.textContent = `${layout.end - layout.start === 1 ? "Question" : "Questions"} ${layout.start + 1}${layout.end - layout.start > 1 ? `–${layout.end}` : ""} of ${state.total}`;
      updateValidation(values, active);
    };
    const showPage = (requested: number, focus = true) => {
      page = requested; updateProgress();
      if (focus) { title.focus({ preventScroll: true }); title.scrollIntoView({ block: "nearest" }); }
    };
    back.addEventListener("click", () => { validatedQuestions.clear(); error.textContent = ""; showPage(page - 1); });
    root.addEventListener("input", updateProgress);
    root.addEventListener("change", updateProgress);
    root.addEventListener("click", updateProgress);
    root.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled || completed) return;
      const values = answerMap();
      const active = getVisibleQuestions(survey.questions, values);
      const regular = active.filter((question) => !isContactQuestion(question));
      const layout = getSurveyPage(regular.length, survey.appearance, page);
      const last = page === layout.totalPages - 1;
      const checking = last ? active : [...(page === 0 ? active.filter(isContactQuestion) : []), ...regular.slice(layout.start, layout.end)];
      const invalid = checking.find((question) => hasMissingRequiredAnswer(question, values[question.id])) ?? checking.find((question) => getQuestionAnswerError(question, values[question.id]));
      if (invalid) {
        validatedQuestions.clear();
        checking.forEach((question) => validatedQuestions.add(question.id));
        error.textContent = "";
        const index = regular.indexOf(invalid);
        const first = getSurveyPage(regular.length, survey.appearance, 0);
        showPage(isContactQuestion(invalid) ? 0 : Math.floor(index / Math.max(1, first.end)), false);
        const field = fields.find((field) => field.dataset.questionId === invalid.id)!;
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: "start", behavior: "instant" });
        return;
      }
      validatedQuestions.clear();
      updateValidation(values, active);
      if (!root.reportValidity()) return;
      error.textContent = "";
      if (!last) { showPage(page + 1); return; }
      const cleaned = cleanSurveyAnswers(survey.questions, values);
      const answers = Object.entries(cleaned).map(([question_id, value]) => ({ question_id, value }));
      submitting = true;
      submit.disabled = true;
      back.disabled = true;
      try {
        await onSubmit(answers);
        completed = true;
        const closeControl = root.querySelector<HTMLButtonElement>("[data-fujiflag-close]");
        const previousContent = Array.from(root.childNodes);
        root.replaceChildren();
        root.classList.add("ff-survey-completed");
        if (preview) {
          const toolbar = document.createElement("div");
          toolbar.className = "ff-survey-preview-toolbar";
          const notice = document.createElement("span");
          notice.textContent = "Preview only. No response was sent.";
          const reset = document.createElement("button");
          reset.type = "button";
          reset.textContent = "Back to questions";
          reset.className = "ff-survey-secondary";
          reset.addEventListener("click", () => {
            completed = false;
            submitting = false;
            submit.disabled = false;
            back.disabled = false;
            root.classList.remove("ff-survey-completed");
            if (overlay) root.setAttribute("aria-label", survey.survey.title);
            root.replaceChildren(...previousContent);
            updateAppearance(survey.appearance);
            showPage(0);
          });
          toolbar.append(notice, reset);
          root.append(toolbar);
        }
        if (closeControl) root.append(closeControl);
        if (overlay) root.setAttribute("aria-label", "Survey complete");
        confirmation = document.createElement("section");
        Object.assign(confirmation.style, { margin: "32px 20px", padding: "32px 20px 20px", background: "#ffffff", border: "1px solid #e8ebe7", borderRadius: "20px", boxShadow: "0 12px 40px -24px rgba(36,51,40,0.22)" });
        renderCompanyBrand(confirmation, true);
        const success = document.createElement("div");
        success.setAttribute("aria-hidden", "true");
        Object.assign(success.style, { display: "flex", alignItems: "center", justifyContent: "center", width: "64px", height: "64px", margin: "0 auto 20px", background: "#edf6f0", color: "#397458", border: "1px solid #dcebe3", borderRadius: "20px", boxShadow: "0 0 0 6px #f7faf8" });
        // Static shape from the shared AnimateIcons square-check component (MIT).
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        for (const [key, value] of Object.entries({ width: "30", height: "30", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" })) svg.setAttribute(key, value);
        const box = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        for (const [key, value] of Object.entries({ x: "3", y: "3", width: "18", height: "18", rx: "2" })) box.setAttribute(key, value);
        const tick = document.createElementNS("http://www.w3.org/2000/svg", "path");
        tick.setAttribute("d", "m9 12 2 2 4-4");
        svg.append(box, tick);
        success.append(svg);
        const eyebrow = document.createElement("p");
        eyebrow.textContent = preview ? "Completion preview" : "Response received";
        Object.assign(eyebrow.style, { margin: "0 0 8px", fontSize: "10px", fontWeight: "700", letterSpacing: "0.12em", textTransform: "uppercase", color: "#537260" });
        const thanksHeading = document.createElement("h2");
        thanksHeading.textContent = "Thank you!";
        thanksHeading.tabIndex = -1;
        Object.assign(thanksHeading.style, { margin: "0", fontSize: "32px", lineHeight: "1.2", fontWeight: "800", letterSpacing: "-0.04em" });
        const thanks = document.createElement("p");
        thanks.textContent = preview ? "This is what respondents see after submitting your survey." : "Your response has been submitted.";
        Object.assign(thanks.style, { margin: "8px 0 0", fontSize: "14px", lineHeight: "1.7", color: "#4b5563" });
        const appreciation = document.createElement("p");
        appreciation.textContent = "Your time and perspective make a difference.";
        Object.assign(appreciation.style, { margin: "4px 0 0", fontSize: "13px", lineHeight: "1.7", color: "#6b7280" });
        const done = document.createElement("p");
        done.textContent = preview ? "Preview only. No response was sent." : overlay ? "You’re all done. You can close this survey." : "You’re all done. Thanks for sharing your thoughts.";
        Object.assign(done.style, { margin: "26px 0 0", paddingTop: "18px", borderTop: "1px solid #f0f1ef", fontSize: "11px", lineHeight: "1.6", color: "#7a807c" });
        confirmation.append(success, eyebrow, thanksHeading, thanks, appreciation, done);
        root.append(confirmation, this.renderCompletionBranding(document));
        root.scrollTop = 0;
        thanksHeading.focus({ preventScroll: true });
      } catch (requestError) {
        if (requestError instanceof PublicSurveyRequestError && requestError.status === 410) {
          completed = true;
          const closeControl = root.querySelector<HTMLButtonElement>("[data-fujiflag-close]");
          const heading = document.createElement("h2");
          heading.textContent = "This survey is closed";
          heading.tabIndex = -1;
          const message = document.createElement("p");
          message.textContent = "The response limit has been reached. Thank you for your interest.";
          root.replaceChildren(...(closeControl ? [closeControl] : []), heading, message);
          heading.focus({ preventScroll: true });
          return;
        }
        submitting = false;
        submit.disabled = false;
        back.disabled = false;
        error.textContent = "Could not submit your response. Please try again.";
      }
    });
    const updateAppearance = (appearance: SurveyAppearance) => {
      const previous = survey.appearance;
      survey.appearance = appearance;
      host.style.backgroundColor = appearance.background_color;
      root.style.setProperty("--survey-font", this.fontFamily(appearance.font_family));
      root.style.setProperty("--survey-text-size", appearance.text_size === "small" ? "12px" : appearance.text_size === "large" ? "16px" : "14px");
      root.style.setProperty("--survey-accent", appearance.accent_color);
      root.style.setProperty("--survey-button-radius", this.buttonRadius(appearance.button_shape));
      title.style.fontSize = appearance.text_size === "small" ? "18px" : appearance.text_size === "large" ? "24px" : "20px";
      if (appearance.full_width_mobile) navigation.dataset.fujiflagFullWidth = "true";
      else delete navigation.dataset.fujiflagFullWidth;
      renderCompanyBrand(header);
      if (confirmation) renderCompanyBrand(confirmation, true);
      showProgress = appearance.presentation_mode === "single" || appearance.presentation_mode === "paged";
      if (showProgress) contactSection.after(progressStrip);
      else progressStrip.remove();
      root.style.setProperty("--survey-question-scroll-margin", showProgress ? "112px" : "16px");
      if (previous.presentation_mode !== appearance.presentation_mode || previous.questions_per_page !== appearance.questions_per_page) {
        page = 0;
        validatedQuestions.clear();
      }
      updateProgress();
    };
    updateAppearance(data.appearance);
    stylesheet.textContent = surveyStyles;
    shadow.append(stylesheet, root);
    return {
      host,
      form: root,
      updateAppearance,
      destroy: () => {
        shadow.querySelectorAll("dialog").forEach((dialog) => {
          if (dialog.open) dialog.close();
          dialog.remove();
        });
        host.remove();
      },
    };
  }

  private renderBranding(): HTMLElement {
    const footer = this.document.createElement("footer");
    footer.className = "ff-survey-branding";
    const brand = this.document.createElement("div");
    const caption = this.document.createElement("span");
    caption.textContent = "Made with";
    const logo = this.document.createElement("img");
    logo.src = "https://fujiflag.com/logo-coloured-compact.webp";
    logo.alt = "";
    logo.width = 30;
    logo.height = 22;
    logo.referrerPolicy = "no-referrer";
    const name = this.document.createElement("strong");
    name.textContent = "FujiFlag";
    const explore = this.document.createElement("a");
    explore.href = "https://fujiflag.com/?utm_source=survey&utm_medium=referral&utm_campaign=survey_footer";
    explore.target = "_blank";
    explore.rel = "noopener noreferrer";
    explore.setAttribute("aria-label", "Explore more with FujiFlag (opens in a new tab)");
    explore.textContent = "Explore more";
    brand.append(caption, logo, name);
    footer.append(brand, explore);
    return footer;
  }

  private renderCompletionBranding(document: Document): HTMLElement {
    const section = document.createElement("footer");
    section.setAttribute("aria-label", "Discover FujiFlag");
    Object.assign(section.style, { padding: "32px 24px", borderTop: "1px solid #e9dfd5", background: "#f5eee7", textAlign: "left", color: "#2b2d2b", fontFamily: "ui-sans-serif, system-ui, sans-serif" });
    const brand = document.createElement("div");
    Object.assign(brand.style, { display: "flex", alignItems: "center", gap: "10px" });
    const logo = document.createElement("img");
    logo.src = "https://fujiflag.com/logo-coloured-compact.webp";
    logo.alt = "";
    logo.width = 48;
    logo.height = 36;
    logo.referrerPolicy = "no-referrer";
    logo.style.objectFit = "contain";
    logo.addEventListener("error", () => logo.remove());
    const name = document.createElement("span");
    name.textContent = "FujiFlag";
    Object.assign(name.style, { fontSize: "22px", fontWeight: "800", letterSpacing: "-0.04em" });
    brand.append(logo, name);
    const heading = document.createElement("h3");
    heading.textContent = "Better products start with listening.";
    Object.assign(heading.style, { maxWidth: "400px", margin: "20px 0 0", fontSize: "28px", lineHeight: "1.2", letterSpacing: "-0.035em" });
    const description = document.createElement("p");
    description.textContent = "Collect feedback, control releases, and fine-tune your app. Bring it all together with FujiFlag.";
    Object.assign(description.style, { maxWidth: "420px", margin: "12px 0 0", fontSize: "13px", lineHeight: "1.8", color: "#6c645e" });
    const link = document.createElement("a");
    link.textContent = "Explore more";
    link.href = "https://fujiflag.com/?utm_source=survey&utm_medium=referral&utm_campaign=survey_thank_you";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", "Explore more with FujiFlag (opens in a new tab)");
    Object.assign(link.style, { display: "inline-flex", alignItems: "center", minHeight: "40px", marginTop: "22px", padding: "0 20px", borderRadius: "8px", background: "#E4724F", color: "#ffffff", fontSize: "13px", fontWeight: "600", textDecoration: "none", outlineOffset: "3px" });
    const highlights = document.createElement("dl");
    Object.assign(highlights.style, { display: "grid", gap: "20px", margin: "28px 0 0" });
    for (const [title, detail] of [["Surveys", "Hear what matters to your users."], ["Feature flags", "Roll out changes at your own pace."], ["Experimentation", "Test ideas and learn what works."]]) {
      const item = document.createElement("div");
      Object.assign(item.style, { paddingLeft: "16px", borderLeft: "2px solid #d6ae96" });
      const label = document.createElement("dt");
      label.textContent = title;
      Object.assign(label.style, { fontSize: "14px", fontWeight: "700" });
      const detailText = document.createElement("dd");
      detailText.textContent = detail;
      Object.assign(detailText.style, { margin: "5px 0 0", fontSize: "12px", lineHeight: "1.7", color: "#6c645e" });
      item.append(label, detailText);
      highlights.append(item);
    }
    section.append(brand, heading, description, link, highlights);
    return section;
  }

  private openImagePreview(source: string, label: string, opener: HTMLButtonElement): void {
    const document = this.document;
    const dialog = document.createElement("dialog"); dialog.className = "ff-survey-image-dialog"; dialog.setAttribute("aria-label", `Image preview: ${label}`);
    Object.assign(dialog.style, { width: "min(960px, calc(100vw - 32px))", maxHeight: "90dvh", boxSizing: "border-box", border: "0", borderRadius: "12px", padding: "20px", background: "white", color: "#111827", fontFamily: "ui-sans-serif, system-ui, sans-serif" });
    const title = document.createElement("h2"); title.textContent = label || "Image preview"; title.style.margin = "0 0 16px"; title.style.fontSize = "16px";
    const image = document.createElement("img"); image.src = source; image.alt = label; image.referrerPolicy = "no-referrer"; Object.assign(image.style, { width: "100%", maxHeight: "70dvh", objectFit: "contain", display: "block" });
    const close = document.createElement("button"); close.type = "button"; close.textContent = "Close image"; Object.assign(close.style, { display: "block", margin: "16px 0 0 auto", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", background: "white", cursor: "pointer", font: "inherit" });
    let closed = false;
    const cleanup = () => { if (closed) return; closed = true; if (dialog.open) dialog.close(); dialog.remove(); if (opener.isConnected) opener.focus(); };
    close.addEventListener("click", cleanup); dialog.addEventListener("cancel", (event) => { event.preventDefault(); cleanup(); }); dialog.addEventListener("close", cleanup); dialog.addEventListener("click", (event) => { if (event.target === dialog) cleanup(); });
    dialog.append(title, image, close); opener.getRootNode().appendChild(dialog); dialog.showModal(); close.focus();
  }

  private renderQuestion(question: SurveyRenderData["questions"][number], survey: SurveyRenderData): HTMLFieldSetElement {
    const document = this.document;
    const field = document.createElement("fieldset");
    field.className = "ff-survey-question";
    field.dataset.questionId = question.id;
    field.tabIndex = -1;
    field.style.outline = "none";
    field.style.scrollMarginTop = "var(--survey-question-scroll-margin)";
    const legend = document.createElement("legend");
    const number = survey.questions.filter((item) => !isContactQuestion(item)).indexOf(question) + 1;
    const heading = document.createElement("span");
    heading.textContent = `${isContactQuestion(question) ? "" : `${number}. `}${question.title || "Untitled question"}`;
    legend.append(heading);
    if (question.required) {
      const required = document.createElement("span");
      required.className = "ff-survey-required";
      required.textContent = " *";
      legend.append(required);
    }
    field.append(legend);
    if (question.description) {
      const description = document.createElement("p");
      description.className = "ff-survey-description";
      description.textContent = question.description;
      field.append(description);
    }
    const options = Array.isArray(question.settings.options) ? question.settings.options as Array<{ id: string; label: string; assetRef?: string }> : [];
    if (question.type === "address") {
      const grid = document.createElement("div"); grid.className = "ff-survey-address-grid";
      const extra = document.createElement("details"); extra.dataset.fullRow = "true";
      const summary = document.createElement("summary"); summary.textContent = "More address details (optional)";
      Object.assign(summary.style, { cursor: "pointer", fontSize: "12px", color: "#6b7280", padding: "4px 0" });
      const optionalGrid = document.createElement("div"); optionalGrid.className = "ff-survey-address-grid"; extra.append(summary, optionalGrid);
      for (const definition of addressFields) {
        const label = document.createElement("label"); label.textContent = definition.label; label.style.fontSize = "12px";
        if (definition.key === "line1" || definition.key === "line2") label.dataset.fullRow = "true";
        const input = document.createElement("input"); input.type = "text"; input.name = `${question.id}-${definition.key}`; input.dataset.addressKey = definition.key; input.setAttribute("autocomplete", definition.autoComplete); input.maxLength = 255;
        Object.assign(input.style, { display: "block", width: "100%", boxSizing: "border-box", marginTop: "4px", minHeight: "40px", padding: "8px 12px", font: "inherit" });
        label.append(input); (["line1", "city", "country"].includes(definition.key) ? grid : optionalGrid).append(label);
      }
      grid.append(extra); field.append(grid);
    } else if (question.type === "star_rating") {
      const max = Math.max(2, Math.min(10, Number(question.settings.max) || 5));
      const stars = document.createElement("div");
      Object.assign(stars.style, { display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "12px" });
      const labels: HTMLElement[] = [];
      for (let score = 1; score <= max; score++) {
        const label = document.createElement("label");
        Object.assign(label.style, { position: "relative", display: "grid", placeItems: "center", width: "44px", height: "44px", cursor: "pointer", color: "#9ca3af", fontSize: "32px" });
        const input = document.createElement("input");
        input.type = "radio"; input.name = question.id; input.value = String(score);
        input.setAttribute("aria-label", `${score} of ${max} stars`);
        Object.assign(input.style, { position: "absolute", width: "100%", height: "100%", opacity: "0", margin: "0", cursor: "pointer" });
        input.addEventListener("focus", () => { label.style.outline = "2px solid var(--survey-accent)"; });
        input.addEventListener("blur", () => { label.style.outline = ""; });
        input.addEventListener("change", () => labels.forEach((item, index) => { item.style.color = index < score ? "var(--survey-accent)" : "#9ca3af"; }));
        const glyph = document.createElement("span"); glyph.textContent = "★"; glyph.setAttribute("aria-hidden", "true");
        label.append(input, glyph); labels.push(label); stars.append(label);
      }
      field.append(stars);
    } else if (question.type === "slider") {
      const input = document.createElement("input");
      input.type = "range"; input.name = question.id; input.className = "ff-survey-range";
      input.min = String(question.settings.min ?? 0); input.max = String(question.settings.max ?? 100); input.step = String(question.settings.step ?? 1); input.value = input.min;
      input.dataset.answered = "false";
      input.setAttribute("aria-label", question.title);
      Object.assign(input.style, { display: "block", width: "100%", height: "44px", accentColor: "var(--survey-accent)", cursor: "pointer" });
      input.style.setProperty("--ff-range-fill", "0%");
      const output = document.createElement("output"); output.textContent = "Choose a value";
      output.setAttribute("aria-live", "polite");
      const choose = () => { input.dataset.answered = "true"; output.textContent = input.value; input.style.setProperty("--ff-range-fill", `${((Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min)))*100}%`); };
      input.addEventListener("input", choose); input.addEventListener("change", choose); input.addEventListener("pointerup", choose);
      input.addEventListener("keydown", (event) => { if (["ArrowLeft", "ArrowDown", "Home"].includes(event.key)) choose(); });
      const endpoints = document.createElement("div");
      Object.assign(endpoints.style, { display: "flex", justifyContent: "space-between", gap: "16px", fontSize: "12px", marginBottom: "8px" });
      for (const text of [question.settings.lowLabel || input.min, question.settings.highLabel || input.max]) { const span = document.createElement("span"); span.textContent = String(text); endpoints.append(span); }
      field.append(input, endpoints, output);
    } else if (options.length > 0) {
      const multiple = question.type === "checkbox" || Boolean(question.settings.allowMultiple);
      const allOptions = Boolean(question.settings.allowOther)
        ? [...options, { id: "other", label: "Other" }]
        : options;
      const choices = document.createElement("div");
      choices.className = "ff-survey-choices";
      if (question.type === "image_choice") Object.assign(choices.style, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(128px, 100%), 1fr))", gap: "12px", marginTop: "12px" });
      for (const option of allOptions) {
        const label = document.createElement("label");
        label.style.display = "block";
        const input = document.createElement("input");
        input.type = multiple ? "checkbox" : "radio";
        if (!multiple) {
          input.className = "ff-survey-radio";
          Object.assign(input.style, { width: "18px", height: "18px", verticalAlign: "middle" });
        }
        input.name = question.id;
        input.value = option.id;
        if (question.type === "image_choice") {
          const card = document.createElement("div"); card.className = "ff-survey-image-choice"; card.dataset.selected = "false";
          Object.assign(card.style, { position: "relative", minWidth: "0", border: "1px solid #d1d5db", borderRadius: "8px", background: "white" });
          Object.assign(label.style, { display: "block", padding: "8px", cursor: "pointer" });
          input.className = "ff-survey-image-control"; input.setAttribute("aria-label", option.label);
          Object.assign(input.style, { position: "absolute", top: "12px", left: "12px" });
          label.append(input); card.append(label);
          input.addEventListener("change", () => choices.querySelectorAll<HTMLElement>(".ff-survey-image-choice").forEach((item) => {
            const selected = item.querySelector<HTMLInputElement>("input")?.checked === true; item.dataset.selected = String(selected);
            item.style.borderColor = selected ? "var(--survey-accent)" : "#d1d5db";
          }));
          if (isImageSource(option.assetRef)) {
            const image = document.createElement("img"); image.src = option.assetRef; image.alt = ""; image.loading = "lazy"; image.referrerPolicy = "no-referrer";
            image.addEventListener("error", () => { const fallback = document.createElement("span"); fallback.textContent = "Image unavailable"; Object.assign(fallback.style, { display: "grid", placeItems: "center", aspectRatio: "1", background: "#f3f4f6", fontSize: "12px" }); image.replaceWith(fallback); });
            Object.assign(image.style, { width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: "4px" }); label.append(image);
            const zoom = document.createElement("button"); zoom.type = "button"; zoom.textContent = "Zoom"; zoom.setAttribute("aria-label", `Zoom image: ${option.label}`);
            Object.assign(zoom.style, { position: "absolute", right: "12px", top: "12px", border: "1px solid #e5e7eb", borderRadius: "9999px", background: "white", padding: "4px 8px", font: "inherit", fontSize: "12px", cursor: "pointer" });
            zoom.addEventListener("click", () => this.openImagePreview(option.assetRef!, option.label, zoom)); card.append(zoom);
          }
          if (question.settings.showCaptions !== false) { const caption = document.createElement("span"); caption.textContent = option.label; Object.assign(caption.style, { display: "block", textAlign: "center", overflowWrap: "anywhere", marginTop: "8px" }); label.append(caption); }
          choices.append(card);
        } else { label.append(input, ` ${option.label}`); choices.append(label); }
      }
      if (question.type === "dropdown") this.appendDropdown(field, legend, choices, multiple, question.placeholder);
      else field.append(choices);
    } else if (question.type === "yes_no") {
      for (const [value, labelText] of [["true", String(question.settings.yesLabel || "Yes")], ["false", String(question.settings.noLabel || "No")]]) {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "radio"; input.name = question.id; input.value = value;
        input.className = "ff-survey-radio";
        Object.assign(input.style, { width: "18px", height: "18px", verticalAlign: "middle" });
        label.append(input, ` ${labelText} `);
        field.append(label);
      }
    } else if (question.type === "likert") {
      const statements = Array.isArray(question.settings.statements)
        ? question.settings.statements.filter((item): item is string => typeof item === "string")
        : [];
      const labels = Array.isArray(question.settings.labels) && question.settings.labels.length > 0
        ? question.settings.labels.filter((item): item is string => typeof item === "string")
        : ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];
      for (const [index, statement] of statements.entries()) {
        const row = document.createElement("fieldset");
        const statementLabel = document.createElement("legend");
        statementLabel.textContent = statement;
        row.append(statementLabel);
        for (const [labelIndex, labelText] of labels.entries()) {
          const label = document.createElement("label");
          const input = document.createElement("input");
          input.type = "radio";
          input.className = "ff-survey-radio";
          Object.assign(input.style, { width: "18px", height: "18px", verticalAlign: "middle" });
          input.name = `${question.id}-likert-${index}`;
          input.value = String(labelIndex + 1);
          input.required = question.required;
          input.dataset.likertIndex = String(index);
          label.append(input, ` ${labelText} `);
          row.append(label);
        }
        field.append(row);
      }
    } else if (question.type === "nps") {
      const min = Number(question.settings.min ?? 0);
      const max = Number(question.settings.max ?? 10);
      const threshold = Number(question.settings.followUpThreshold ?? 7);
      const enabled = question.settings.followUpEnabled === true;
      const rating = document.createElement("input");
      rating.type = "hidden";
      rating.name = question.id;
      const scale = document.createElement("div");
      Object.assign(scale.style, { display: "flex", flexWrap: "wrap", gap: "12px", marginTop: "12px" });
      const endpoints = document.createElement("div");
      Object.assign(endpoints.style, { display: "flex", justifyContent: "space-between", gap: "16px", fontSize: "12px", marginTop: "8px" });
      for (const text of [question.settings.lowLabel ?? "Not at all likely", question.settings.highLabel ?? "Extremely likely"]) {
        const endpoint = document.createElement("span");
        endpoint.textContent = String(text);
        endpoints.append(endpoint);
      }
      const followUp = document.createElement("div");
      followUp.hidden = true;
      followUp.style.marginTop = "20px";
      const followUpLabel = document.createElement("label");
      followUpLabel.textContent = String(question.settings.followUpQuestion ?? "What could we improve?") + (question.settings.followUpRequired ? "" : " (Optional)");
      const feedback = document.createElement("textarea");
      feedback.setAttribute("data-nps-follow-up", "");
      feedback.placeholder = "Share your feedback…";
      feedback.rows = 3;
      feedback.maxLength = 10000;
      feedback.disabled = true;
      feedback.required = Boolean(question.settings.followUpRequired);
      Object.assign(feedback.style, { display: "block", width: "100%", boxSizing: "border-box", padding: "12px", marginTop: "8px", border: "1px solid #d1d5db", borderRadius: "6px", font: "inherit" });
      followUpLabel.append(feedback);
      followUp.append(followUpLabel);
      const buttons: HTMLButtonElement[] = [];
      for (let score = min; score <= max; score++) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = String(score);
        button.setAttribute("aria-pressed", "false");
        Object.assign(button.style, { width: "40px", height: "40px", border: "1px solid #d1d5db", borderRadius: "4px", background: "white", color: "#111827", cursor: "pointer", font: "inherit" });
        button.addEventListener("click", () => {
          rating.value = String(score);
          for (const item of buttons) {
            const selected = item === button;
            item.setAttribute("aria-pressed", String(selected));
            item.style.background = selected ? "var(--survey-accent)" : "white";
            item.style.color = selected ? "white" : "#111827";
          }
          const show = enabled && score < threshold;
          followUp.hidden = !show;
          feedback.disabled = !show;
          if (!show) feedback.value = "";
        });
        buttons.push(button);
        scale.append(button);
      }
      const scaleGroup = document.createElement("div");
      scaleGroup.style.width = "fit-content";
      scaleGroup.style.maxWidth = "100%";
      scaleGroup.append(scale, endpoints);
      field.append(rating, scaleGroup, followUp);
    } else {
      const input = document.createElement(question.type === "text" && question.settings.multiline ? "textarea" : "input");
      if (input instanceof HTMLInputElement) {
        if (question.type === "date_time") {
          input.type = question.settings.includeTime && !question.settings.includeDate
            ? "time"
            : question.settings.includeTime
              ? "datetime-local"
              : "date";
        } else if (question.type === "number") {
          input.type = "number";
          input.step = "any";
          const min = question.settings.min;
          const max = question.settings.max;
          if (typeof min === "number") input.min = String(min);
          if (typeof max === "number") input.max = String(max);
        } else {
          input.type = question.type === "email" ? "email" : question.type === "phone" ? "tel" : "text";
          if (isContactQuestion(question)) input.setAttribute("autocomplete", question.type === "phone" ? "tel" : question.type);
          input.maxLength = singleLineTextMaxLength;
        }
      }
      if (isContactQuestion(question)) { input.setAttribute("aria-label", question.title); input.setAttribute("aria-required", String(question.required)); }
      input.name = question.id;
      input.placeholder = question.placeholder || (question.type === "phone" ? "+1 202 555 0123" : "");
      input.style.display = "block";
      input.style.width = "100%";
      input.style.boxSizing = "border-box";
      input.classList.add("ff-survey-input");

      input.style.font = "inherit";
      field.append(input);
      if (question.type === "text" && !question.settings.multiline) {
        const hint = document.createElement("p");
        hint.className = "ff-survey-input-hint";
        hint.textContent = `Up to ${singleLineTextMaxLength} characters`;
        field.append(hint);
      }
    }
    const followUpRules = getLogicRules(question).filter((rule) => rule.action === "follow_up");
    const followUpFields: Array<{ rule: typeof followUpRules[number]; wrapper: HTMLDivElement; input: HTMLTextAreaElement }> = [];
    for (const rule of followUpRules) {
      const wrapper = document.createElement("div"); wrapper.hidden = true; wrapper.dataset.logicRule = rule.id;
      wrapper.style.marginTop = "16px";
      const label = document.createElement("label"); label.textContent = `${rule.prompt}${rule.required ? " *" : " (Optional)"}`;
      const statementReference = getLogicStatementReference(question, rule);
      if (statementReference) {
        const context = document.createElement("span"); context.textContent = statementReference + " ";
        Object.assign(context.style, { display: "block", fontSize: "12px", lineHeight: "1.5", color: "#6b7280", marginBottom: "8px" });
        label.prepend(context);
      }
      const input = document.createElement("textarea"); input.dataset.logicFollowUp = rule.id; input.dataset.active = "false";
      input.rows = 3; input.maxLength = 10000; input.required = Boolean(rule.required); input.disabled = true;
      Object.assign(input.style, { display: "block", width: "100%", boxSizing: "border-box", padding: "12px", marginTop: "8px", border: "1px solid #d1d5db", borderRadius: "6px", font: "inherit" });
      label.append(input); wrapper.append(label); field.append(wrapper); followUpFields.push({ rule, wrapper, input });
    }
    const syncFollowUps = () => {
      const form = field.closest("form"); if (!form) return;
      const value = this.collectBaseAnswers(form, survey).find((answer) => answer.question_id === question.id)?.value;
      const active = new Set(activeFollowUps(question, value).map((rule) => rule.id));
      for (const { rule, wrapper, input } of followUpFields) { const show = active.has(rule.id); wrapper.hidden = !show; input.disabled = !show; input.dataset.active = String(show); if (!show) input.value = ""; }
    };
    for (const event of ["input", "change", "click"]) field.addEventListener(event, syncFollowUps);
    return field;
  }

  private appendDropdown(
    field: HTMLFieldSetElement,
    legend: HTMLLegendElement,
    choices: HTMLDivElement,
    multiple: boolean,
    placeholder?: string,
  ): void {
    const details = this.document.createElement("details");
    details.className = "ff-survey-dropdown";
    const trigger = this.document.createElement("summary");
    const selection = this.document.createElement("span");
    const chevron = this.document.createElement("span");
    chevron.className = "ff-survey-dropdown-chevron";
    chevron.setAttribute("aria-hidden", "true");
    const id = `ff-survey-dropdown-${Math.random().toString(36).slice(2)}`;
    legend.id = id;
    selection.id = `${id}-selection`;
    trigger.setAttribute("aria-labelledby", `${legend.id} ${selection.id}`);
    trigger.append(selection, chevron);
    const updateSelection = () => {
      const labels = Array.from(choices.querySelectorAll<HTMLInputElement>("input:checked"))
        .map((option) => option.closest("label")?.textContent?.trim())
        .filter(Boolean);
      selection.textContent = labels.join(", ") || placeholder || (multiple ? "Choose options" : "Choose an option");
      selection.dataset.placeholder = String(labels.length === 0);
    };
    const close = () => {
      trigger.focus();
      details.open = false;
    };
    choices.classList.add("ff-survey-dropdown-menu");
    choices.addEventListener("change", () => {
      updateSelection();
      if (!multiple) close();
    });
    if (multiple) {
      const done = this.document.createElement("button");
      done.type = "button";
      done.className = "ff-survey-dropdown-done";
      done.textContent = "Done";
      done.addEventListener("click", close);
      choices.append(done);
    }
    field.addEventListener("fujiflag:reset-question", () => {
      details.open = false;
      updateSelection();
    });
    details.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !details.contains(event.relatedTarget as Node)) details.open = false;
    });
    details.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !details.open) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    });
    updateSelection();
    details.append(trigger, choices);
    field.append(details);
  }

  private collectAnswers(form: HTMLFormElement, survey: SurveyRenderData): SurveyResponseAnswer[] {
    return this.collectBaseAnswers(form, survey).map((answer) => {
      const field = form.querySelector<HTMLElement>(`[data-question-id="${escapeSurveySelector(answer.question_id)}"]`);
      const followUps: Record<string, string> = {};
      field?.querySelectorAll<HTMLTextAreaElement>("textarea[data-logic-follow-up]").forEach((input) => { if (input.dataset.active === "true" && input.value) followUps[input.dataset.logicFollowUp!] = input.value; });
      return Object.keys(followUps).length ? { ...answer, value: { answer: answer.value, followUps } } : answer;
    });
  }

  private collectBaseAnswers(form: HTMLFormElement, survey: SurveyRenderData): SurveyResponseAnswer[] {
    const answers: SurveyResponseAnswer[] = [];
    for (const question of survey.questions) {
      if (question.type === "address") {
        const field = form.querySelector<HTMLElement>(`[data-question-id="${escapeSurveySelector(question.id)}"]`);
        const address: Record<string, string> = {};
        field?.querySelectorAll<HTMLInputElement>("input[data-address-key]").forEach((input) => { if (input.value.trim()) address[input.dataset.addressKey!] = input.value; });
        if (Object.keys(address).length) answers.push({ question_id: question.id, value: address });
        continue;
      }
      if (question.type === "nps") {
        const field = form.querySelector<HTMLElement>(`[data-question-id="${escapeSurveySelector(question.id)}"]`);
        const rating = field?.querySelector<HTMLInputElement>("input[type=hidden]")?.value;
        if (rating !== undefined && rating !== "") {
          const score = Number(rating);
          const feedback = field?.querySelector<HTMLTextAreaElement>("textarea[data-nps-follow-up]")?.value ?? "";
          answers.push({ question_id: question.id, value: feedback ? { score, followUp: feedback } : score });
        }
        continue;
      }
      if (question.type === "likert") {
        const field = form.querySelector<HTMLElement>(
          `[data-question-id="${escapeSurveySelector(question.id)}"]`,
        );
        const value: Record<string, number> = {};
        field?.querySelectorAll<HTMLInputElement>("input[data-likert-index]:checked").forEach((input) => {
          const index = input.dataset.likertIndex;
          const score = Number(input.value);
          if (index !== undefined && Number.isInteger(score)) value[index] = score;
        });
        if (Object.keys(value).length) answers.push({ question_id: question.id, value });
        continue;
      }
      const inputs = Array.from(
        form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
          `[name="${escapeSurveySelector(question.id)}"]`,
        ),
      );
      const checked = inputs.filter((input): input is HTMLInputElement => input instanceof HTMLInputElement && input.checked);
      if (checked.length) {
        const value = question.type === "star_rating" ? Number(checked[0].value) : question.type === "yes_no" ? checked[0].value === "true" : checked.length === 1 && question.type !== "checkbox" && !question.settings.allowMultiple ? checked[0].value : checked.map((input) => input.value);
        answers.push({ question_id: question.id, value });
        continue;
      }
      // Unselected radio/checkbox controls have values but are not answers.
      if (inputs.some((input) => input instanceof HTMLInputElement && (input.type === "radio" || input.type === "checkbox"))) continue;
      if (question.type === "slider" && (inputs[0] as HTMLInputElement)?.dataset.answered !== "true") continue;
      const value = inputs[0]?.value.trim();
      if (value) answers.push({ question_id: question.id, value: question.type === "number" || question.type === "slider" || question.type === "nps" ? Number(value) : value });
    }
    return answers;
  }

  private fontFamily(font: SurveyRenderData["appearance"]["font_family"]): string {
    return font === "mono" ? "ui-monospace, monospace" : font === "serif" ? "ui-serif, serif" : "ui-sans-serif, system-ui, sans-serif";
  }

  private buttonRadius(shape: SurveyRenderData["appearance"]["button_shape"]): string {
    return shape === "pill" ? "9999px" : shape === "square" ? "0" : "8px";
  }
}

export function escapeSurveySelector(value: string): string {
  return typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, "\\$&");
}

// Shared rendering and validation helpers for custom survey previews.
export {
  activeFollowUps,
  cleanSurveyAnswers,
  getQuestionAnswerError,
  getSurveyPage,
  getSurveyProgress,
  getVisibleQuestions,
  hasMissingRequiredAnswer,
};
