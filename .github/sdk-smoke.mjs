import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToString } from "react-dom/server";
import { act, create } from "react-test-renderer";
import { createClient } from "@fujiflag/js";
import { SurveyRenderer } from "@fujiflag/js/survey-renderer";
import { FujiFlagProvider, useFlag } from "@fujiflag/react";

const require = createRequire(import.meta.url);
for (const entry of [
  require.resolve("@fujiflag/react"),
  fileURLToPath(import.meta.resolve("@fujiflag/react")),
]) {
  assert.match(readFileSync(entry, "utf8"), /^["']use client["'];/);
}
assert.equal(typeof require("@fujiflag/js").createClient, "function");
assert.equal(typeof require("@fujiflag/react").useFlags, "function");
assert.equal(
  typeof require("@fujiflag/js/survey-renderer").SurveyRenderer,
  "function",
);
assert.equal(typeof SurveyRenderer, "function");

let requests = 0;
globalThis.fetch = async () => {
  requests++;
  return Response.json({ flags: { beta: true } });
};
assert.equal(await createClient({ apiKey: "test" }).getFlagValue("beta"), true);
function Probe() {
  const { value } = useFlag("beta");
  return React.createElement("span", null, String(value));
}
const app = React.createElement(
  FujiFlagProvider,
  { config: { apiKey: "test" } },
  React.createElement(Probe),
);
const server = require("@fujiflag/react");
function ServerProbe() {
  return React.createElement(
    "span",
    null,
    String(server.useFlag("beta").value),
  );
}
const ssr = React.createElement(
  server.FujiFlagProvider,
  { config: { apiKey: "test" } },
  React.createElement(ServerProbe),
);
assert.equal(renderToString(ssr), "<span>null</span>");
assert.equal(requests, 1);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let tree;
await act(async () => {
  tree = create(app);
});
assert.deepEqual(tree.toJSON().children, ["true"]);
await act(async () => tree.unmount());
console.log(
  "SDK smoke tests passed on Node",
  process.version,
  "and React",
  React.version,
);
