# @fujiflag/js

Evaluate FujiFlag feature flags, measure experiment outcomes, and display surveys in a browser or Node.js app. React apps can install [@fujiflag/react](https://www.npmjs.com/package/@fujiflag/react) instead.

## Read your first flag

```sh
npm install @fujiflag/js
```

Copy an **environment read key** from FujiFlag. Use a separate key for each environment. Browser code is visible to users, so keep management credentials on your server.

```js
import { createClient } from "@fujiflag/js";

const client = createClient({
  apiKey: "YOUR_ENVIRONMENT_READ_KEY",
  context: { targetingKey: "user-42", plan: "pro" },
});

async function showCheckout() {
  try {
    return await client.getFlagValue("new-checkout", false);
  } catch (error) {
    console.warn("Could not load checkout flag", error);
    return false;
  }
}
```

The fallback applies when the key is absent. A failed request rejects the promise. In TypeScript, use `client.getFlagValue<boolean>("new-checkout", false)` to specify the expected value type.

Use one client per browser session. On a server, create a client per request when using user-specific context or tracking. For stateless reads, call `client.evaluate({ targetingKey: "user-42" })` with an explicit context.

## Target users and inspect results

- `getFlagValues()` returns the evaluated values for all keys. Concurrent reads share an evaluation.
- `getFlagEvaluation(key, fallback)` returns `{ value, detail }`. Check `detail?.reason` to understand the result.
- `getEvaluation()` returns both the flags and their details. `evaluateDetailed(context)` performs a one-off evaluation.
- `getFlag(key)` and `getFlags()` fetch raw flag definitions.
- `updateEvaluationContext({ plan: "team" })` merges attributes. Replace the entire context with `setEvaluationContext({})` on logout.

Use a stable string for `targetingKey`. Other attributes can be strings, finite numbers or booleans. Send only attributes needed for targeting.

## Configuration

| Option | Default | Behavior |
| --- | --- | --- |
| `apiKey` | Required | Environment read key |
| `baseURL` | `https://api.fujiflag.com` | Set to `http://localhost:8080` for local development |
| `context` | `{}` | Targeting attributes for the current user |
| `cacheTTL` | `300000` | Cache lifetime in milliseconds. Set to `0` to disable caching |
| `refreshInterval` | `0` | Milliseconds between background flag evaluations. Zero disables polling |
| `requestTimeout` | `10000` | Positive timeout in milliseconds per attempt, including the response body |
| `maxRetries` | `2` | Additional read attempts, from 0 to 5 |
| `eventTracking` | `false` | Request assignment receipts for experiment outcomes |

Reads retry network failures, timeouts and HTTP 408, 500, 502, 503 and 504 responses. The delay starts at 200 ms and doubles each time. The SDK returns errors carrying a Retry-After header to the caller without retrying. Events are sent once. Survey submissions are sent again only when an older API explicitly rejects SDK attribution before recording the response.

## Refresh flags

Set `refreshInterval: 60000` to check flags every minute. Read once at startup and subscribe for subsequent successful polls.

```js
const unsubscribe = client.onRefresh(({ flags }) => {
  console.log(flags["new-checkout"]);
});

// When the app shuts down
unsubscribe();
client.stopPolling();
```

Call `invalidateFlag(key)` or `clearCache()` to force a fresh read on the next request. Changing the TTL with `setCacheTTL(milliseconds)` clears cached results.

## Measure experiments

Enable `eventTracking` and set a stable `context.targetingKey`. After evaluating a flag, call `await client.track("checkout_completed")` when the action succeeds. Only matching measured assignments are submitted. A one-off evaluation can be passed to `track(name, { evaluation })`. Avoid automatically resending events after an ambiguous failure.

## Display surveys

Page targeting supports exact matches, prefixes and RE2 regular expressions. For example, `^/checkout(/|[?]|$)` matches the checkout page and its children. Regex rules check both the path with query string and the full HTTP(S) URL without the fragment. Invalid patterns never match.

```js
const runtime = client.createSurveyRuntime();
await runtime.loadSurveys({ autoDisplay: true });
// On unmount
runtime.destroy();
```

In a browser, use `runtime.mountSurvey(id, element)` for inline placement or `runtime.openSurvey(id)` for a manual overlay. To build your own form, fetch `getPublicSurvey(id)` and pass the returned survey to `submitPublicSurveyResponse(survey, answers)` to preserve its publication ID. The public endpoint receives no API key.

Survey submissions are attributed to `sdk` by default. Pass a `shareSource` when the submission should be attributed to a different delivery channel.

```js
await client.submitPublicSurveyResponse(survey, answers, { shareSource: "email" });
```

If a survey closes, the SDK displays the configured closed-survey message. A custom form can read `closedMessage` from a `PublicSurveyRequestError` with status `410` when the API supplies a message.

## Compatibility

ES modules and CommonJS are supported. Use a modern browser or Node.js with native fetch and AbortController. CI checks Node.js 22 and 24. Survey rendering requires a DOM. For a plain script tag, load `dist/index.umd.js` from a pinned package version and call `FujiFlag.createClient(options)`.

[Report an issue](https://github.com/FujiFlag/sdks/issues) · [Contribute](https://github.com/FujiFlag/sdks/blob/main/CONTRIBUTING.md) · MIT
