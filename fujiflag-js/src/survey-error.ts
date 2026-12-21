/** An unavailable or closed public survey, distinct from a network failure. */
export class PublicSurveyRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly apiError?: string,
    public readonly closedMessage?: string,
  ) {
    super(status === 410 ? closedMessage || "This survey is closed. The response limit has been reached." : "Public survey request failed.");
    this.name = "PublicSurveyRequestError";
  }
}
