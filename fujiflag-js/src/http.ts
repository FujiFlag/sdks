import type { FujiFlagConfig } from "./types";

export function integer(
  name: string,
  value: number,
  min = 0,
  max = 2147483647,
) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new RangeError(
      `${name} must be an integer between ${min} and ${max}`,
    );
  return value;
}

export class HttpClient {
  private readonly baseURL: string;
  private readonly timeout: number;
  private readonly retries: number;

  constructor(config: FujiFlagConfig) {
    const {
      baseURL = "https://api.fujiflag.com",
      requestTimeout = 10000,
      maxRetries = 2,
    } = config;
    let url: URL;
    try {
      url = new URL(baseURL);
    } catch {
      throw new TypeError("baseURL must be an absolute HTTP(S) URL");
    }
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.href.includes("?") ||
      url.href.includes("#")
    )
      throw new TypeError(
        "baseURL must be an HTTP(S) URL without credentials, query or fragment",
      );
    this.baseURL = url.href.replace(/\/+$/, "");
    this.timeout = integer("requestTimeout", requestTimeout, 1);
    this.retries = integer("maxRetries", maxRetries, 0, 5);
  }

  async send<T>(
    endpoint: string,
    init: RequestInit,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    const retries =
      init.method === "GET" ||
      endpoint === "/api/evaluate" ||
      endpoint === "/api/survey-delivery"
        ? this.retries
        : 0;
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout);
      let response: Response | undefined;
      try {
        response = await fetch(this.baseURL + endpoint, {
          ...init,
          signal: controller.signal,
          redirect: "error",
        });
        if (
          attempt === retries ||
          ![408, 500, 502, 503, 504].includes(response.status) ||
          response.headers?.has("retry-after")
        )
          return await read(response);
      } catch (error) {
        if (attempt === retries || (response && !controller.signal.aborted)) {
          if (controller.signal.aborted)
            throw new Error("FujiFlag request timed out");
          throw error;
        }
      } finally {
        clearTimeout(timer);
        if (response?.body && !response.bodyUsed)
          void response.body.cancel().catch(() => {});
      }
      await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** attempt));
    }
  }
}
