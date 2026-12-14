import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/survey-renderer.ts"],
  format: ["cjs", "esm", "iife"],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: false,
  globalName: "FujiFlag",
  outExtension({ format }) {
    if (format === "iife") {
      return {
        js: ".umd.js",
      };
    }
    return {};
  },
});
