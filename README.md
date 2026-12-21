# FujiFlag SDKs

[![SDK checks](https://github.com/FujiFlag/sdks/actions/workflows/sdk-release.yml/badge.svg?branch=main)](https://github.com/FujiFlag/sdks/actions/workflows/sdk-release.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Evaluate feature flags, track experiment outcomes and display surveys with [FujiFlag](https://fujiflag.com).

| SDK | Install | Guide |
| --- | --- | --- |
| JavaScript and TypeScript | `npm install @fujiflag/js` | [Browser and Node.js](./fujiflag-js/README.md) |
| React | `npm install @fujiflag/react` | [Provider, hooks and surveys](./fujiflag-react/README.md) |

React includes the JavaScript SDK. Both packages ship TypeScript declarations, ES modules and CommonJS builds. CI tests Node.js 22 and 24 with React 18 and 19.

## Evaluate a flag

Create a boolean flag called `new-checkout` and copy the read key for your environment. Keep management credentials out of browser code.

```js
import { createClient } from "@fujiflag/js";

const client = createClient({
  apiKey: "YOUR_ENVIRONMENT_READ_KEY",
  context: { targetingKey: "user-42" },
});

const enabled = await client.getFlagValue("new-checkout", false)
  .catch(() => false);
```

The second argument handles a missing key. The catch handler chooses the same default if the request fails. On a server, create a client per request when using user-specific context.

## Project resources

- [Release notes](CHANGELOG.md) and [GitHub Releases](https://github.com/FujiFlag/sdks/releases)
- [Report a bug or suggest a feature](https://github.com/FujiFlag/sdks/issues/new/choose)
- [Run the test suite and contribute](CONTRIBUTING.md)
- [MIT license](LICENSE)
