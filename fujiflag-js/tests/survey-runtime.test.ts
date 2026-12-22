import { Window } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FujiFlagClient } from "../src/client";
import { WebSurveyRuntime } from "../src/survey-runtime";
import type {
  PublicSurvey,
  PublicSurveyQuestion,
  SurveyAppearance,
} from "../src/types";

let browser: Window;
beforeEach(() => {
  browser = new Window({ url: "https://app.example.com" });
  vi.stubGlobal("window", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("HTMLElement", browser.HTMLElement);
  vi.stubGlobal("HTMLInputElement", browser.HTMLInputElement);
  vi.stubGlobal("HTMLTextAreaElement", browser.HTMLTextAreaElement);
  vi.stubGlobal("CSS", browser.CSS);
});
afterEach(async () => {
  await browser.happyDOM.close();
  vi.unstubAllGlobals();
});

function question(
  id: string,
  type = "text",
  settings = {},
  required = true,
): PublicSurveyQuestion {
  return { id, type, settings, required, title: `Question ${id}` };
}
async function mount(
  questions: PublicSurveyQuestion[],
  mode: "all" | "single" | "paged" | "legacy" = "single",
  pageSize = 2,
  design: Partial<SurveyAppearance> = {},
  deliveryMode: "inline" | "modal" | "popover" = "inline",
) {
  const survey: PublicSurvey = {
    version: 2,
    publication_id: "publication",
    publication_version: 1,
    survey: {
      id: "feedback",
      title: "Customer feedback",
      description: "Tell us more",
    },
    appearance: {
      accent_color: "#f97316",
      background_color: "#ffffff",
      font_family: "sans",
      button_shape: "rounded",
      company_name: "Acme",
      company_logo_url: "https://example.com/logo.png",
      ...(mode === "legacy"
        ? {}
        : { presentation_mode: mode, questions_per_page: pageSize }),
      ...design,
    },
    questions,
  };
  const submit = vi.fn().mockResolvedValue({});
  const client = {
    getSurveyDeliveries: vi
      .fn()
      .mockResolvedValue([
        { survey, delivery: { display_mode: deliveryMode } },
      ]),
    submitPublicSurveyResponse: submit,
  } as unknown as FujiFlagClient;
  const runtime = new WebSurveyRuntime(client);
  await runtime.loadSurveys();
  const target = browser.document.createElement("div");
  browser.document.body.append(target);
  let form: HTMLFormElement;
  if (deliveryMode !== "inline") {
    runtime.openSurvey("feedback");
    form = browser.document
      .querySelector("[data-fujiflag-survey-modal] [data-fujiflag-survey-surface]")!
      .shadowRoot!.querySelector("form") as unknown as HTMLFormElement;
  } else {
    form = runtime.mountSurvey(
      "feedback",
      target as unknown as HTMLElement,
    ) as HTMLFormElement;
  }
  return { runtime, form, submit, survey };
}
function surveyShadow(form: HTMLFormElement): ShadowRoot {
  return form.getRootNode() as ShadowRoot;
}

function enter(form: HTMLFormElement, name: string, value: string) {
  const input = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[name="${name}"]`,
  )!;
  input.value = value;
  input.dispatchEvent(
    new browser.Event("input", { bubbles: true }) as unknown as Event,
  );
}
function next(form: HTMLFormElement) {
  form.dispatchEvent(
    new browser.Event("submit", {
      bubbles: true,
      cancelable: true,
    }) as unknown as Event,
  );
}
function back(form: HTMLFormElement) {
  Array.from(form.querySelectorAll("button"))
    .find((button) => button.textContent === "Back")!
    .click();
}

describe("survey presentation", () => {
  it("shows progress only in single-question and paged layouts, including one-page surveys", async () => {
    for (const mode of ["legacy", "all", "single", "paged"] as const) {
      const { form, runtime } = await mount([question("one")], mode);
      if (mode === "single" || mode === "paged") {
        expect(form.querySelector('[role="progressbar"]')).not.toBeNull();
        const row = form.querySelector('[data-fujiflag-survey-progress]')!.firstElementChild!;
        expect(row.children[0].textContent).toBe("Question 1 of 1");
        expect((row.children[1] as HTMLElement).hidden).toBe(mode === "single");
        if (mode === "paged") expect(row.children[1].textContent).toBe("Page 1 of 1");
        enter(form, "one", "Done");
        expect(form.querySelector('[data-fujiflag-survey-progress]')!.textContent).not.toMatch(/\d+%/);
        expect(form.querySelector('[role="progressbar"]')!.getAttribute("aria-valuenow")).toBe("1");
      } else expect(form.querySelector('[role="progressbar"]')).toBeNull();
      runtime.destroy();
    }
  });
  it.each(["modal", "popover"] as const)("keeps the compact %s confirmation visible until Close", async (mode) => {
    const opener = browser.document.createElement("button");
    browser.document.body.append(opener);
    opener.focus();
    const { form, submit } = await mount(
      [question("one", "text", {}, false)],
      "all",
      2,
      {},
      mode,
    );
    expect(form.querySelector('[aria-label="Discover FujiFlag"]')).toBeNull();
    next(form);
    await vi.waitFor(() =>
      expect(form.textContent).toContain("Your response has been submitted"),
    );
    expect(submit).toHaveBeenCalledTimes(1);
    expect(
      browser.document.querySelector("[data-fujiflag-survey-modal]"),
    ).not.toBeNull();
    const link = form.querySelector<HTMLAnchorElement>(
      '[aria-label="Explore more with FujiFlag (opens in a new tab)"]',
    )!;
    expect(link.href).toContain("utm_campaign=survey_thank_you");
    expect(link.rel).toBe("noopener noreferrer");
    expect(link.target).toBe("_blank");
    expect(link.closest("footer")?.textContent).toContain("Made with");
    expect(form.textContent).not.toContain("Better products start with listening");
    expect(surveyShadow(form).activeElement?.textContent).toBe("Thank you!");
    form.querySelector<HTMLButtonElement>("[data-fujiflag-close]")!.click();
    expect(
      browser.document.querySelector("[data-fujiflag-survey-modal]"),
    ).toBeNull();
    expect(browser.document.activeElement).toBe(opener);
  });

  it("shows completion branding only after a successful submission", async () => {
    const { form, submit } = await mount(
      [question("one", "text", {}, false)],
      "all",
    );
    submit.mockRejectedValueOnce(new Error("Unavailable"));
    next(form);
    await vi.waitFor(() =>
      expect(form.textContent).toContain("Could not submit your response"),
    );
    expect(form.querySelector('[aria-label="Discover FujiFlag"]')).toBeNull();
    next(form);
    await vi.waitFor(() => {
      expect(form.textContent).toContain("Your response has been submitted.");
      expect(form.querySelector('[aria-label="Discover FujiFlag"]')?.textContent)
        .toContain("Made with");
    });
    expect(form.textContent).not.toContain("Better products start with listening");
    expect(form.querySelector("[data-fujiflag-close]")).toBeNull();
    expect(submit).toHaveBeenCalledTimes(2);
  });
  it("applies saved branding visibility, text size, and responsive button settings", async () => {
    const { form } = await mount([question("one")], "all", 2, {
      show_branding: false,
      text_size: "large",
      full_width_mobile: true,
    });
    expect(form.textContent).not.toContain("Acme");
    expect(form.querySelector("header img")).toBeNull();
    expect(form.style.getPropertyValue("--survey-text-size")).toBe("16px");
    expect(form.querySelector("h2")?.style.fontSize).toBe("24px");
    expect(
      form.querySelector('[data-fujiflag-full-width="true"]'),
    ).not.toBeNull();
    expect(
      Array.from(surveyShadow(form).querySelectorAll("style")).some((style) =>
        style.textContent?.includes("@container"),
      ),
    ).toBe(true);
  });
  it("validates each page, retains earlier answers, and submits one complete response", async () => {
    const { form, submit, survey } = await mount([
      question("first"),
      question("number", "number", { min: 0, max: 10 }),
      question("last", "yes_no"),
    ]);
    expect(form.querySelector("img")?.getAttribute("src")).toBe(
      "https://example.com/logo.png",
    );
    expect(form.textContent).toContain("Acme");
    expect(form.querySelector('[role="progressbar"]')!.getAttribute("aria-valuetext")).toBe("0 of 3 answered");
    expect(
      form.querySelector<HTMLInputElement>('[name="first"]')?.maxLength,
    ).toBe(255);
    expect(
      form.querySelector<HTMLFieldSetElement>('[data-question-id="number"]')
        ?.disabled,
    ).toBe(true);
    next(form);
    expect(form.textContent).toContain("An answer is required");
    expect(form.querySelector('[data-survey-required-error]')?.textContent).toBe("Some required questions are left unanswered.");
    expect(form.querySelector('[data-question-id="first"] [data-question-error]')?.textContent).toBe("An answer is required.");
    expect(submit).not.toHaveBeenCalled();
    enter(form, "first", "Hello");
    expect(form.querySelector<HTMLElement>('[data-survey-required-error]')!.hidden).toBe(true);
    next(form);
    expect(form.textContent).toContain("Question 2 of 3");
    next(form);
    expect(form.querySelector<HTMLElement>('[data-survey-required-error]')!.hidden).toBe(false);
    enter(form, "number", "11");
    expect(form.querySelector<HTMLElement>('[data-survey-required-error]')!.hidden).toBe(true);
    next(form);
    expect(form.textContent).toContain("less than or equal to 10");
    expect(submit).not.toHaveBeenCalled();
    enter(form, "number", "0");
    back(form);
    expect(form.querySelector<HTMLInputElement>('[name="first"]')?.value).toBe(
      "Hello",
    );
    expect(form.querySelector('[role="progressbar"]')!.getAttribute("aria-valuetext")).toBe("2 of 3 answered");
    expect(
      form.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow"),
    ).toBe("2");
    expect(
      form.querySelector<HTMLElement>("[data-fujiflag-progress-fill]")?.style
        .transform,
    ).toBe(`translateX(${(2 / 3) * 100 - 100}%)`);
    next(form);
    next(form);
    form
      .querySelector<HTMLInputElement>('[name="last"][value="false"]')!
      .click();
    expect(form.querySelector('[role="progressbar"]')!.getAttribute("aria-valuetext")).toBe("3 of 3 answered");
    next(form);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit).toHaveBeenCalledWith(survey, [
      { question_id: "first", value: "Hello" },
      { question_id: "number", value: 0 },
      { question_id: "last", value: false },
    ]);
    await vi.waitFor(() => expect(form.textContent).toContain("Thank you"));
    expect(form.textContent).toContain("Acme");
  });

  it("keeps an NPS follow-up when its page is hidden and restores it on Back", async () => {
    const { form, submit } = await mount([
      question("rating", "nps", {
        min: 0,
        max: 10,
        followUpEnabled: true,
        followUpRequired: true,
        followUpThreshold: 7,
      }),
      question("last"),
    ]);
    const rating = form.querySelector('[data-question-id="rating"]')!;
    Array.from(rating.querySelectorAll("button"))
      .find((button) => button.textContent === "0")!
      .click();
    next(form);
    expect(submit).not.toHaveBeenCalled();
    const followUp = rating.querySelector<HTMLTextAreaElement>("textarea")!;
    followUp.value = "Too slow";
    followUp.dispatchEvent(
      new browser.Event("input", { bubbles: true }) as unknown as Event,
    );
    next(form);
    expect(form.querySelector('[role="progressbar"]')!.getAttribute("aria-valuetext")).toBe("1 of 2 answered");
    back(form);
    expect(followUp.value).toBe("Too slow");
    next(form);
    enter(form, "last", "Thanks");
    next(form);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0][1][0]).toEqual({
      question_id: "rating",
      value: { score: 0, followUp: "Too slow" },
    });
  });

  it("shows the configured page size and keeps optional unanswered questions skippable", async () => {
    const { form, submit } = await mount(
      [
        question("one", "text", {}, false),
        question("two", "text", {}, false),
        question("three", "text", {}, false),
      ],
      "paged",
      2,
    );
    expect(
      Array.from(form.querySelectorAll("fieldset")).filter(
        (field) => !field.hidden,
      ),
    ).toHaveLength(2);
    next(form);
    expect(form.textContent).toContain("Page 2 of 2");
    expect(
      Array.from(form.querySelectorAll("fieldset")).filter(
        (field) => !field.hidden,
      ),
    ).toHaveLength(1);
    expect(submit).not.toHaveBeenCalled();
    next(form);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  });

  it("renders all questions together when presentation settings are absent", async () => {
    const { form } = await mount([question("one"), question("two")], "legacy");
    expect(
      Array.from(form.querySelectorAll("fieldset")).every(
        (field) => !field.hidden && !field.disabled,
      ),
    ).toBe(true);
    expect(form.textContent).not.toContain("Page 1 of");
    expect(form.querySelector('button[type="submit"]')?.textContent).toBe(
      "Submit response",
    );
  });
});

describe("star rating, slider, and image choice", () => {
  it("requires interaction, retains numeric zero, and submits stable image ids", async () => {
    const { form, submit } = await mount(
      [
        question("stars", "star_rating", { max: 5 }),
        question("slider", "slider", { min: 0, max: 10, step: 0.5 }),
        question("images", "image_choice", {
          options: [
            {
              id: "a",
              label: "First image",
              assetRef: "https://example.com/a.png",
            },
          ],
          allowMultiple: true,
          showCaptions: false,
        }),
      ],
      "all",
    );
    next(form);
    expect(submit).not.toHaveBeenCalled();
    expect(form.textContent).toContain("An answer is required");
    const star = form.querySelector<HTMLInputElement>(
      'input[name="stars"][value="4"]',
    )!;
    star.checked = true;
    star.dispatchEvent(
      new browser.Event("change", { bubbles: true }) as unknown as Event,
    );
    next(form);
    expect(submit).not.toHaveBeenCalled();
    enter(form, "slider", "0");
    const image = form.querySelector<HTMLInputElement>('input[name="images"]')!;
    expect(image.getAttribute("aria-label")).toBe("First image");
    expect(
      form.querySelector('img[src="https://example.com/a.png"]'),
    ).not.toBeNull();
    image.checked = true;
    image.dispatchEvent(
      new browser.Event("change", { bubbles: true }) as unknown as Event,
    );
    next(form);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0][1]).toEqual([
      { question_id: "stars", value: 4 },
      { question_id: "slider", value: 0 },
      { question_id: "images", value: ["a"] },
    ]);
  });

  it("does not load unsafe image URLs", async () => {
    const { form } = await mount([
      question("image", "image_choice", {
        options: [{ id: "a", label: "A", assetRef: "javascript:alert(1)" }],
      }),
    ]);
    expect(form.querySelector("fieldset img")).toBeNull();
  });
});

it("renders uploaded inline image options", async () => {
  const source =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
  const { form } = await mount([
    question("images", "image_choice", {
      options: [{ id: "upload", label: "Uploaded image", assetRef: source }],
    }),
  ]);
  expect(form.querySelector("fieldset img")?.getAttribute("src")).toBe(source);
});

it("requires conditional follow-ups and removes them when the answer changes", async () => {
  const { form, submit } = await mount(
    [
      question("choice", "multiple_choice", {
        options: [
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ],
        logic: {
          version: 1,
          rules: [
            {
              id: "why",
              condition: { operator: "includes", value: "a" },
              action: "follow_up",
              prompt: "Why A?",
              required: true,
            },
          ],
        },
      }),
    ],
    "all",
  );
  const a = form.querySelector<HTMLInputElement>('input[value="a"]')!;
  a.click();
  next(form);
  expect(submit).not.toHaveBeenCalled();
  expect(form.textContent).toContain("follow-up");
  const details = form.querySelector<HTMLTextAreaElement>(
    'textarea[data-logic-follow-up="why"]',
  )!;
  expect(details.disabled).toBe(false);
  details.value = "Because";
  details.dispatchEvent(
    new browser.Event("input", { bubbles: true }) as unknown as Event,
  );
  const b = form.querySelector<HTMLInputElement>('input[value="b"]')!;
  b.click();
  expect(details.disabled).toBe(true);
  expect(details.value).toBe("");
  a.click();
  details.value = "New reason";
  details.dispatchEvent(
    new browser.Event("input", { bubbles: true }) as unknown as Event,
  );
  next(form);
  await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][1]).toEqual([
    {
      question_id: "choice",
      value: { answer: "a", followUps: { why: "New reason" } },
    },
  ]);
});
it("skips required questions in every layout and discards answers hidden by branching", async () => {
  for (const mode of ["all", "single", "paged"] as const) {
    const { form, submit, runtime } = await mount(
      [
        question("first", "multiple_choice", {
          options: [
            { id: "skip", label: "Skip" },
            { id: "stay", label: "Stay" },
          ],
          logic: {
            version: 1,
            rules: [
              {
                id: "route",
                condition: { operator: "includes", value: "skip" },
                action: "skip",
                targetKey: "last",
              },
            ],
          },
        }),
        question("middle", "text", {}, true),
        question("last", "text", { logicKey: "last" }, true),
      ],
      mode,
      2,
    );
    const skip = form.querySelector<HTMLInputElement>('input[value="skip"]')!;
    skip.click();
    expect(
      form.querySelector<HTMLFieldSetElement>('[data-question-id="middle"]')!
        .hidden,
    ).toBe(true);
    if (mode === "single") next(form);
    enter(form, "last", "Answer");
    next(form);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0][1]).toEqual([
      { question_id: "first", value: "skip" },
      { question_id: "last", value: "Answer" },
    ]);
    runtime.destroy();
  }
});

it("renders dropdown answers behind a disclosure and submits the selected option", async () => {
  const { form, submit, survey } = await mount([
    question("color", "dropdown", { options: [{ id: "blue", label: "Blue" }] }),
  ], "all");
  const dropdown = form.querySelector("details")!;
  expect(dropdown.open).toBe(false);
  expect(dropdown.querySelector("summary")!.textContent).toBe("Choose an option");
  dropdown.open = true;
  dropdown.querySelector("input")!.click();
  expect(dropdown.open).toBe(false);
  expect(dropdown.querySelector("summary")!.textContent).toBe("Blue");

  next(form);
  await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(survey, [
    { question_id: "color", value: "blue" },
  ]));
});

it("zooms image choices without selecting them and returns focus when closed", async () => {
  const { form, runtime } = await mount([question("image", "image_choice", { options: [{ id: "a", label: "Mountain", assetRef: "https://example.com/a.png" }] })], "all", 2, { accent_color: "#0066ff" });
  const input = form.querySelector<HTMLInputElement>('input[value="a"]')!;
  const zoom = form.querySelector<HTMLButtonElement>('[aria-label="Zoom image: Mountain"]')!;
  zoom.click();
  const dialog = surveyShadow(form).querySelector("dialog")!;
  expect(dialog.open).toBe(true);
  expect(input.checked).toBe(false);
  expect(dialog.querySelector("img")?.getAttribute("src")).toBe("https://example.com/a.png");
  dialog.querySelector("button")!.click();
  expect(surveyShadow(form).querySelector("dialog")).toBeNull();
  expect(surveyShadow(form).activeElement).toBe(zoom);
  input.click();
  expect(form.querySelector(".ff-survey-image-choice")?.getAttribute("data-selected")).toBe("true");
  zoom.click(); runtime.destroy();
  expect(surveyShadow(form).querySelector("dialog")).toBeNull();
});

it("end rules show Submit in every layout, validate active follow-ups, and discard remaining answers without auto-submitting", async () => {
  for (const mode of ["all", "single", "paged"] as const) {
    const { form, submit, runtime } = await mount([
      question("before"),
      question("route", "yes_no", { logic: { version: 1, rules: [
        { id: "end", action: "skip", endSurvey: true, condition: { operator: "equals", value: true } },
        { id: "why", action: "follow_up", prompt: "Why finish?", required: true, condition: { operator: "equals", value: true } },
      ] } }),
      question("skipped"), question("last"),
    ], mode);
    enter(form, "before", "Done");
    if (mode === "single") next(form);
    // Stale answers must be cleared even when they were previously collected.
    enter(form, "skipped", "Stale");
    enter(form, "last", "Stale");
    form.querySelector<HTMLInputElement>('input[name="route"][value="true"]')!.click();
    expect(submit).not.toHaveBeenCalled();
    expect(form.querySelector('button[type="submit"]')!.textContent).toBe("Submit response");
    for (const id of ["skipped", "last"]) {
      expect(form.querySelector<HTMLFieldSetElement>(`[data-question-id="${id}"]`)!.hidden).toBe(true);
      expect(form.querySelector<HTMLInputElement>(`[name="${id}"]`)!.value).toBe("");
    }
    form.querySelector<HTMLInputElement>('input[name="route"][value="false"]')!.click();
    if (mode !== "all") expect(form.querySelector('button[type="submit"]')!.textContent).toBe("Next");
    form.querySelector<HTMLInputElement>('input[name="route"][value="true"]')!.click();
    next(form);
    expect(submit).not.toHaveBeenCalled();
    expect(form.textContent).toContain("Please answer the follow-up");
    const why = form.querySelector<HTMLTextAreaElement>('[data-logic-follow-up="why"]')!;
    why.value = "Finished";
    why.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
    next(form);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0][1]).toEqual([
      { question_id: "before", value: "Done" },
      { question_id: "route", value: { answer: true, followUps: { why: "Finished" } } },
    ]);
    runtime.destroy();
  }
});


it("routes stars, sliders, and NPS through skips in every presentation layout", async () => {
  for (const mode of ["all", "single", "paged"] as const) {
    for (const type of ["star_rating", "slider", "nps"] as const) {
      const score = type === "star_rating" ? 2 : 0;
      const { form, submit, runtime } = await mount([
        question("first", type, {
          min: 0, max: type === "star_rating" ? 5 : type === "nps" ? 10 : 100, step: 1,
          logic: { version: 1, rules: [{ id: "route", condition: { operator: "lte", value: 2 }, action: "skip", targetKey: "last" }] },
        }),
        question("middle", "text", {}, true),
        question("last", "text", { logicKey: "last" }, true),
      ], mode, 2);
      const first = form.querySelector<HTMLElement>('[data-question-id="first"]')!;
      if (type === "star_rating") first.querySelector<HTMLInputElement>(`input[value="${score}"]`)!.click();
      else if (type === "slider") {
        const slider = first.querySelector<HTMLInputElement>('input[type="range"]')!;
        slider.value = String(score);
        slider.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
      } else Array.from(first.querySelectorAll("button")).find((button) => button.textContent === String(score))!.click();
      expect(form.querySelector<HTMLFieldSetElement>('[data-question-id="middle"]')!.hidden).toBe(true);
      if (mode === "single") next(form);
      enter(form, "last", "Answer");
      next(form);
      await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
      expect(submit.mock.calls[0][1]).toEqual([{ question_id: "first", value: score }, { question_id: "last", value: "Answer" }]);
      runtime.destroy();
    }
  }
});

it("supports required NPS follow-ups in the shared rule format", async () => {
  const { form, submit } = await mount([question("nps", "nps", {
    logic: { version: 1, rules: [{ id: "why", condition: { operator: "lte", value: 2 }, action: "follow_up", prompt: "Tell us more", required: true }] },
  })], "all");
  const field = form.querySelector<HTMLElement>('[data-question-id="nps"]')!;
  Array.from(field.querySelectorAll("button")).find((button) => button.textContent === "0")!.click();
  const details = field.querySelector<HTMLTextAreaElement>('[data-logic-follow-up="why"]')!;
  expect(details.disabled).toBe(false);
  next(form);
  expect(submit).not.toHaveBeenCalled();
  details.value = "Slow";
  details.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  next(form);
  await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][1]).toEqual([{ question_id: "nps", value: { answer: 0, followUps: { why: "Slow" } } }]);
});


it("identifies the triggering Likert statement beside each follow-up", async () => {
  const { form, submit } = await mount([question("likert", "likert", {
    statements: ["The product is easy to use", "Support is helpful"],
    labels: ["Disagree", "Neutral", "Agree"],
    logic: { version: 1, rules: [0,1].map((index) => ({ id: `why-${index}`, condition: { operator: "lte", value: 1, statementIndex: index }, action: "follow_up", prompt: "Why did you choose this answer?" })) },
  })], "all");
  form.querySelector<HTMLInputElement>('input[name="likert-likert-0"][value="3"]')!.click();
  form.querySelector<HTMLInputElement>('input[name="likert-likert-1"][value="1"]')!.click();
  const active = form.querySelector<HTMLElement>('[data-logic-rule="why-1"]')!;
  expect(active.hidden).toBe(false);
  expect(active.textContent).toContain("Regarding statement 2: “Support is helpful”");
  expect(form.querySelector<HTMLElement>('[data-logic-rule="why-0"]')!.hidden).toBe(true);
  const input = active.querySelector("textarea")!;
  input.value = "Support took too long";
  input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
  next(form);
  await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][1]).toEqual([{ question_id: "likert", value: { answer: { 0: 3, 1: 1 }, followUps: { "why-1": "Support took too long" } } }]);
});


it("shows the required-answer summary beside Submit with individual errors until all required answers are filled", async () => {
  const { form, submit } = await mount([question("first"), question("second"), question("optional", "text", {}, false)], "all");
  const summary = form.querySelector<HTMLElement>('[data-survey-required-error]')!;
  const firstMissing = form.querySelector<HTMLFieldSetElement>('[data-question-id="first"]')!;
  const firstScroll = vi.spyOn(firstMissing, "scrollIntoView");
  expect(form.querySelector('[role="progressbar"]')).toBeNull();
  expect(summary.hidden).toBe(true);
  next(form);
  expect(surveyShadow(form).activeElement).toBe(firstMissing);
  expect(firstScroll).toHaveBeenCalledWith({ block: "start", behavior: "instant" });
  expect(surveyShadow(form).getElementById(firstMissing.getAttribute("aria-describedby")!)!.textContent).toBe("An answer is required.");
  expect(summary.textContent).toBe("Some required questions are left unanswered.");
  expect(summary.hidden).toBe(false);
  expect(form.querySelector('button[type="submit"]')?.getAttribute("aria-describedby")).toBe(summary.id);
  expect(Array.from(form.querySelectorAll<HTMLElement>('[data-question-error]')).filter((error) => !error.hidden)).toHaveLength(2);
  expect(submit).not.toHaveBeenCalled();
  enter(form, "first", "First");
  expect(summary.hidden).toBe(false);
  next(form);
  expect(surveyShadow(form).activeElement).toBe(form.querySelector('[data-question-id="second"]'));
  enter(form, "second", "Second");
  expect(summary.hidden).toBe(true);
  expect(form.querySelector('button[type="submit"]')?.hasAttribute("aria-describedby")).toBe(false);
  next(form);
  await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
});

it("clears the required-answer summary when branching skips an unanswered required question", async () => {
  const { form, submit } = await mount([
    question("route", "multiple_choice", { options: [{ id:"stay", label:"Stay" },{ id:"skip", label:"Skip" }], logic: { version:1, rules:[{ id:"route", condition:{ operator:"includes", value:"skip" }, action:"skip", targetKey:"last" }] } }),
    question("middle"), question("last", "text", { logicKey:"last" }, false),
  ], "all");
  form.querySelector<HTMLInputElement>('input[value="stay"]')!.click();
  next(form);
  const summary = form.querySelector<HTMLElement>('[data-survey-required-error]')!;
  expect(summary.hidden).toBe(false);
  form.querySelector<HTMLInputElement>('input[value="skip"]')!.click();
  expect(summary.hidden).toBe(true);
  next(form);
  await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][1]).toEqual([{ question_id:"route", value:"skip" }]);
});

it("groups unnumbered contacts above question 1, validates them on Next, and preserves them in submission", async () => {
  const { form, submit } = await mount([
    { ...question("name", "name"), title: "Name" },
    { ...question("email", "email"), title: "Email" },
    { ...question("phone", "phone", {}, false), title: "Phone" },
    { ...question("address", "address"), title: "Address" },
    question("first"), question("second"),
  ]);
  const section = form.querySelector<HTMLElement>('section[aria-label="Contact information"]')!;
  expect(section.hidden).toBe(false);
  expect(section.querySelector("legend")!.textContent).toBe("Name *");
  expect(form.querySelector('[data-question-id="first"] legend')!.textContent).toBe("1. Question first *");
  expect(form.textContent).toContain("Question 1 of 2");
  enter(form, "first", "Good");
  next(form);
  expect(section.hidden).toBe(false);
  expect(form.textContent).toContain("An answer is required.");
  enter(form, "name", "Ada Lovelace");
  enter(form, "email", "invalid");
  next(form);
  expect(form.textContent).toContain("Enter a valid email address.");
  enter(form, "email", "ada@example.com");
  enter(form, "phone", "+44 20 7946 0958");
  enter(form, "address-line1", "1 Main Street");
  next(form);
  expect(form.textContent).toContain("Enter a street address, city, and country.");
  enter(form, "address-city", "London");
  enter(form, "address-country", "UK");
  next(form);
  expect(section.hidden).toBe(true);
  expect(form.textContent).toContain("Question 2 of 2");
  back(form);
  expect(section.hidden).toBe(false);
  expect(form.querySelector<HTMLInputElement>('[name="email"]')!.value).toBe("ada@example.com");
  next(form);
  enter(form, "second", "No further comments");
  next(form);
  await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce());
  expect(submit.mock.calls[0][1]).toEqual(expect.arrayContaining([
    { question_id: "email", value: "ada@example.com" },
    { question_id: "address", value: { line1: "1 Main Street", city: "London", country: "UK" } },
  ]));
});

it("omits empty contact sections and permits a survey containing only contact fields", async () => {
  const ordinary = await mount([question("text")]);
  expect(ordinary.form.querySelector<HTMLElement>('section[aria-label="Contact information"]')!.hidden).toBe(true);
  const { form, submit } = await mount([question("email", "email")]);
  enter(form, "email", "ada@example.com"); next(form);
  await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce());
});
