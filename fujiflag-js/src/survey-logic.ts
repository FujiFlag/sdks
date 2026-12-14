import { groupSurveyQuestions } from "./contact-information";

type LogicQuestion = {
  id?: string | number;
  type: string;
  settings: Record<string, unknown>;
};
export type LogicRule = {
  id: string;
  condition: {
    operator: "answered" | "equals" | "includes" | "lt" | "lte" | "gt" | "gte";
    value: string | number | boolean;
    statementIndex?: number;
  };
  action: "follow_up" | "skip";
  prompt?: string;
  required?: boolean;
  targetKey?: string;
  endSurvey?: boolean;
};
export const logicQuestionTypes = [
  "nps",
  "yes_no",
  "multiple_choice",
  "checkbox",
  "dropdown",
  "image_choice",
  "star_rating",
  "slider",
  "likert",
];
export const choiceQuestionTypes = [
  "multiple_choice",
  "checkbox",
  "dropdown",
  "image_choice",
];
export function getLogicRules(question: LogicQuestion): LogicRule[] {
  return (
    (question.settings.logic as { rules?: LogicRule[] } | undefined)?.rules ??
    []
  );
}
export function logicKey(question: LogicQuestion): string {
  return String(question.settings.logicKey ?? question.id ?? "");
}
export function answerValue(value: unknown): unknown {
  return value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "answer" in value
    ? (value as { answer: unknown }).answer
    : value;
}
export function answerFollowUps(value: unknown): Record<string, string> {
  return value &&
    typeof value === "object" &&
    "answer" in value &&
    "followUps" in value
    ? ((value as { followUps: Record<string, string> }).followUps ?? {})
    : {};
}
export function ruleMatches(rule: LogicRule, value: unknown): boolean {
  let answer = answerValue(value);
  if (answer === undefined || answer === null || answer === "") return false;
  if (rule.condition.statementIndex !== undefined)
    answer = (answer as Record<string, unknown>)?.[
      rule.condition.statementIndex
    ];
  if (answer && typeof answer === "object" && "score" in answer && typeof answer.score === "number") answer = answer.score;
  const expected = rule.condition.value;
  switch (rule.condition.operator) {
    case "answered":
      return Array.isArray(answer)
        ? answer.length > 0
        : typeof answer === "string" && answer.trim().length > 0;
    case "equals":
      return answer === expected;
    case "includes":
      return Array.isArray(answer)
        ? answer.includes(expected)
        : answer === expected;
    case "lt":
      return typeof answer === "number" && answer < Number(expected);
    case "lte":
      return typeof answer === "number" && answer <= Number(expected);
    case "gt":
      return typeof answer === "number" && answer > Number(expected);
    case "gte":
      return typeof answer === "number" && answer >= Number(expected);
  }
}
export function activeFollowUps(question: LogicQuestion, value: unknown) {
  return getLogicRules(question).filter(
    (rule) => rule.action === "follow_up" && ruleMatches(rule, value),
  );
}
export function withLogicAnswer(
  question: LogicQuestion,
  previous: unknown,
  answer: unknown,
): unknown {
  const existing = answerFollowUps(previous);
  const followUps = Object.fromEntries(
    activeFollowUps(question, answer).flatMap((rule) =>
      existing[rule.id] ? [[rule.id, existing[rule.id]]] : [],
    ),
  );
  return Object.keys(followUps).length ? { answer, followUps } : answer;
}
export function getLogicFollowUpError(question: LogicQuestion, value: unknown) {
  const followUps = answerFollowUps(value);
  for (const rule of activeFollowUps(question, value)) {
    const text = followUps[rule.id] ?? "";
    if (rule.required && !text.trim())
      return "Please answer the follow-up question.";
    if (text.length > 10000)
      return "Use 10000 characters or fewer for follow-up answers.";
  }
}
export function getVisibleQuestions<T extends LogicQuestion>(
  questions: T[],
  answers: Record<string, unknown>,
): T[] {
  questions = groupSurveyQuestions(questions);
  const result: T[] = [];
  for (let index = 0; index < questions.length; index++) {
    const question = questions[index];
    result.push(question);
    const skip = getLogicRules(question).find(
      (rule) =>
        rule.action === "skip" &&
        ruleMatches(rule, answers[String(question.id)]),
    );
    if (skip) {
      if (skip.endSurvey) break;
      const target = questions.findIndex(
        (candidate) => logicKey(candidate) === skip.targetKey,
      );
      if (target > index) index = target - 1;
    }
  }
  return result;
}
export function cleanSurveyAnswers<T extends LogicQuestion>(
  questions: T[],
  answers: Record<string, unknown>,
) {
  const result: Record<string, unknown> = {};
  for (const question of getVisibleQuestions(questions, answers)) {
    const value = answers[String(question.id)];
    if (value !== undefined)
      result[String(question.id)] = withLogicAnswer(
        question,
        value,
        answerValue(value),
      );
  }
  return result;
}


export function getLogicStatementReference(
  question: LogicQuestion,
  rule: LogicRule,
): string | undefined {
  const index = rule.condition.statementIndex;
  if (question.type !== "likert" || index === undefined) return;
  const statement = Array.isArray(question.settings.statements)
    ? question.settings.statements[index]
    : undefined;
  if (typeof statement === "string" && statement.trim())
    return `Regarding statement ${index + 1}: “${statement}”`;
}
