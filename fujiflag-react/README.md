# @fujiflag/react

Use FujiFlag feature flags, experiment results and surveys in React. The package includes [@fujiflag/js](https://www.npmjs.com/package/@fujiflag/js) as a dependency.

```sh
npm install @fujiflag/react
```

## Show a feature

Place one provider above the components that read flags. Supply an **environment read key**. Never put management credentials in browser code.

```tsx
"use client";

import { FujiFlagProvider, useFlag } from "@fujiflag/react";

function Checkout() {
  const { value, loading, error } = useFlag<boolean>("new-checkout", false);
  if (loading) return <p>Loading checkout…</p>;
  if (error || !value) return <a href="/checkout">Checkout</a>;
  return <a href="/express">Express checkout</a>;
}

export default function App() {
  return (
    <FujiFlagProvider config={{
      apiKey: "YOUR_ENVIRONMENT_READ_KEY",
      context: { targetingKey: "user-42", plan: "pro" },
      refreshInterval: 60000,
    }}>
      <Checkout />
    </FujiFlagProvider>
  );
}
```

Missing keys use the supplied fallback. Request failures populate `error`. Successful background polls update mounted flag hooks. The provider stops polling on unmount.

## Next.js and React Server Components

The package marks its React entry points with `"use client"`. Put hooks in a Client Component. A Server Component can render the provider with serializable configuration and children. The first render shows the loading state. Flag requests start after mount.

For server-side evaluation, install `@fujiflag/js` directly and create a request-scoped client. Avoid sharing user context across requests.

## Hooks

| Hook | Use |
| --- | --- |
| `useFlag(key, fallback)` | Read `value`, `loading` and `error` |
| `useFlagEvaluation(key, fallback)` | Also inspect `detail?.reason` and experiment metadata |
| `useFlags()` | Read all evaluated values from `flags` |
| `useEvaluationContext()` | Read `context`, replace it with `setEvaluationContext` or merge attributes with `updateEvaluationContext` |
| `useFujiFlag()` | Access the JS client. Returns null until initialization succeeds |
| `useSurveyDeliveries()` | Read eligible `surveys`, `loading` and `error` |

Use a stable string for `targetingKey` and strings, finite numbers or booleans for other attributes. Clear the context on logout with `setEvaluationContext({})`.

## Experiments and surveys

Enable `eventTracking` and supply a stable targeting key. In an action handler, call `await client?.track("checkout_completed")` after a successful checkout using the client returned by `useFujiFlag()`. Only eligible measured assignments contribute to the outcome.

Place `<FujiFlagSurveyAutoDisplay />` under the provider once to enable dashboard-controlled overlays. Use `<FujiFlagSurveyHost surveyId="YOUR_SURVEY_ID" />` for inline placement. Both components are exported from `@fujiflag/react`.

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

Reads retry network failures, timeouts and HTTP 408, 500, 502, 503 and 504 responses. The delay starts at 200 ms and doubles each time. The SDK returns errors carrying a Retry-After header to the caller without retrying. Events and survey submissions are sent once.

## Compatibility

Requires React 16.14 or later with the JSX runtime. CI checks React 18 and 19 with Node.js 22 and 24, including server rendering and mounting the packaged hooks. TypeScript declarations, ES modules and CommonJS are included.

[Report an issue](https://github.com/FujiFlag/sdks/issues) · [Contribute](https://github.com/FujiFlag/sdks/blob/main/CONTRIBUTING.md) · MIT
