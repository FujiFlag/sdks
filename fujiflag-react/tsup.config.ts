import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: true,
  banner: { js: '"use client";' },
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: false,
  minify: false,
  external: ["@fujiflag/js", "react"],
});
