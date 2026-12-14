import { getContactAnswerError } from "./contact-information";
import { getVisibleQuestions } from "./survey-logic";
import { answerValue, getLogicFollowUpError, activeFollowUps, answerFollowUps } from "./survey-logic";
import type { PublicSurveyQuestion, SurveyAppearance } from "./types";

// Matches the dashboard and API's single-line text limit.
export const singleLineTextMaxLength = 255;

export function isAnswerEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && !value.trim()) ||
    (Array.isArray(value) && !value.length) ||
    (typeof value === "object" && !Object.keys(value).length)
  );
}

export function getQuestionAnswerError(
  question: PublicSurveyQuestion,
  value: unknown,
): string | undefined {
  const original = value;
  value = answerValue(value);
  if (isAnswerEmpty(value))
    return question.required ? "An answer is required." : undefined;
  const followUpError = getLogicFollowUpError(question, original);
  if (followUpError) return followUpError;
  const contactError = getContactAnswerError(question, value);
  if (contactError) return contactError;
  if (question.type === "text") {
    if (typeof value !== "string") return "Enter a text answer.";
    if (!question.settings.multiline) {
      if (/[\r\n]/.test(value)) return "Enter a single-line answer.";
      if (value.length > singleLineTextMaxLength)
        return `Use ${singleLineTextMaxLength} characters or fewer.`;
    }
  }
  if (question.type === "star_rating" || question.type === "slider") {
    const min =
      question.type === "star_rating" ? 1 : Number(question.settings.min ?? 0);
    const max = Number(
      question.settings.max ?? (question.type === "star_rating" ? 5 : 100),
    );
    const step =
      question.type === "star_rating" ? 1 : Number(question.settings.step ?? 1);
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < min ||
      value > max ||
      Math.abs((value - min) / step - Math.round((value - min) / step)) > 1e-7
    )
      return `Choose a value from ${min} to ${max} in steps of ${step}.`;
  }
  if (question.type === "image_choice") {
    const options =
      (question.settings.options as Array<{ id: string }> | undefined) ?? [];
    const ids = question.settings.allowMultiple ? value : [value];
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      new Set(ids).size !== ids.length ||
      ids.some(
        (id) =>
          typeof id !== "string" || !options.some((option) => option.id === id),
      )
    )
      return "Choose a valid image option.";
  }
  if (question.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value))
      return "Enter a valid number.";
    const { min, max } = question.settings;
    if (typeof min === "number" && value < min)
      return `Enter a number greater than or equal to ${min}.`;
    if (typeof max === "number" && value > max)
      return `Enter a number less than or equal to ${max}.`;
  }
  if (question.type === "nps") {
    const answer = value as { score?: number; followUp?: string };
    const score = typeof value === "number" ? value : answer?.score;
    const followUp =
      typeof answer?.followUp === "string" ? answer.followUp : "";
    if (
      question.settings.followUpEnabled &&
      question.settings.followUpRequired &&
      typeof score === "number" &&
      score < Number(question.settings.followUpThreshold ?? 7) &&
      !followUp.trim()
    )
      return "Please answer the follow-up question.";
  }
  if (question.type === "likert" && question.required) {
    const statements =
      (question.settings.statements as string[] | undefined) ?? [];
    if (
      statements.some(
        (_, index) =>
          typeof (value as Record<string, unknown>)?.[index] !== "number",
      )
    )
      return "Please rate every statement.";
  }
}

export function getSurveyPage(
  total: number,
  appearance: SurveyAppearance,
  requestedPage: number,
) {
  const mode = appearance.presentation_mode ?? "all";
  const configured = appearance.questions_per_page ?? 5;
  const size =
    mode === "single"
      ? 1
      : mode === "paged"
        ? Math.min(
            100,
            Math.max(
              1,
              Number.isFinite(configured) ? Math.floor(configured) : 5,
            ),
          )
        : Math.max(1, total);
  const totalPages = Math.max(1, Math.ceil(total / size));
  const page = Math.max(0, Math.min(totalPages - 1, requestedPage));
  return {
    page,
    totalPages,
    start: page * size,
    end: Math.min(total, (page + 1) * size),
  };
}

export function getSurveyProgress(
  questions: PublicSurveyQuestion[],
  answers: Record<string, unknown>,
) {
  questions = getVisibleQuestions(questions, answers);
  const answered = questions.filter(
    (question) =>
      !isAnswerEmpty(answers[question.id]) &&
      !getQuestionAnswerError(question, answers[question.id]),
  ).length;
  return {
    answered,
    total: questions.length,
    remaining: questions.length - answered,
  };
}


export function hasMissingRequiredAnswer(
  question: Pick<PublicSurveyQuestion, "type" | "settings" | "required">,
  value: unknown,
): boolean {
  const answer = answerValue(value);
  if (isAnswerEmpty(answer)) return question.required;
  if (question.type === "address" && question.required) {
    const address = answer as Record<string, unknown>;
    return ["line1", "city", "country"].some((key) => typeof address?.[key] !== "string" || !(address[key] as string).trim());
  }
  const followUps = answerFollowUps(value);
  if (activeFollowUps(question, value).some((rule) => rule.required && !(followUps[rule.id] ?? "").trim())) return true;
  if (question.type === "nps" && question.settings.followUpEnabled === true && question.settings.followUpRequired === true) {
    const legacy = answer as { score?: number; followUp?: string };
    const score = typeof answer === "number" ? answer : legacy?.score;
    if (typeof score === "number" && score < Number(question.settings.followUpThreshold ?? 7) && !(typeof legacy?.followUp === "string" ? legacy.followUp : "").trim()) return true;
  }
  if (question.type === "likert" && question.required) {
    const statements = (question.settings.statements as string[] | undefined) ?? [];
    return statements.some((_, index) => typeof (answer as Record<string, unknown>)?.[index] !== "number");
  }
  return false;
}
