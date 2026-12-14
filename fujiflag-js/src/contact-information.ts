/** Contact fields always precede the numbered survey questions. */
export const contactTypes = ["name", "email", "phone", "address"] as const;
export function isContactQuestion(question: { type: string }) {
  return (contactTypes as readonly string[]).includes(question.type);
}
export function groupSurveyQuestions<T extends { type: string }>(questions: T[]) {
  return [
    ...questions.filter(isContactQuestion),
    ...questions.filter((question) => !isContactQuestion(question)),
  ];
}
export const addressFields = [
  { key: "line1", label: "Street address", autoComplete: "address-line1" },
  { key: "line2", label: "Apartment, suite, etc. (optional)", autoComplete: "address-line2" },
  { key: "city", label: "City", autoComplete: "address-level2" },
  { key: "region", label: "State / province", autoComplete: "address-level1" },
  { key: "postalCode", label: "Postal code", autoComplete: "postal-code" },
  { key: "country", label: "Country", autoComplete: "country-name" },
] as const;
export function getContactAnswerError(question: { type: string; required?: boolean }, value: unknown): string | undefined {
  if (!isContactQuestion(question)) return;
  if (question.type === "address") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return "Enter an address.";
    const address = value as Record<string, unknown>;
    if (Object.entries(address).some(([key, text]) => !addressFields.some((field) => field.key === key) || typeof text !== "string" || text.length > 255 || /[\r\n]/.test(text))) return "Enter valid address fields of 255 characters or fewer.";
    const started = Object.values(address).some((text) => typeof text === "string" && text.trim());
    if ((question.required || started) && ["line1", "city", "country"].some((key) => typeof address[key] !== "string" || !(address[key] as string).trim())) return "Enter a street address, city, and country.";
    return;
  }
  if (typeof value !== "string" || /[\r\n]/.test(value) || value.length > 255) return "Enter a single-line answer of 255 characters or fewer.";
  if (question.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return "Enter a valid email address.";
  if (question.type === "phone" && !/^\+[0-9][0-9 ().-]*$/.test(value.trim())) return "Include the country code, for example +1 202 555 0123.";
  if (question.type === "phone" && (value.replace(/\D/g, "").length < 7 || value.replace(/\D/g, "").length > 15)) return "Enter a phone number with 7 to 15 digits.";
}
