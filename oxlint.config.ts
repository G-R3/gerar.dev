import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

// Adding the `nextjs` plugin only makes its rules available. The Cloudflare
// preset turns every rule category off, so this config enables each rule by
// name. It reads the names from the installed Oxlint's schema, so the list
// updates when Oxlint does.
function nextjsRules() {
  const oxlintDirectory = dirname(
    createRequire(import.meta.url).resolve("oxlint/package.json"),
  );

  const schema = readFileSync(
    join(oxlintDirectory, "configuration_schema.json"),
    "utf8",
  );

  const names = [...new Set(schema.match(/(?<=")nextjs\/[a-z-]+(?=")/g) ?? [])];

  if (names.length === 0) {
    throw new Error("Found no nextjs rules in Oxlint's configuration schema");
  }

  return names;
}

export default defineConfig({
  ...cloudflare,
  plugins: [...(cloudflare.plugins ?? []), "nextjs"],
  jsPlugins: [
    ...(cloudflare.jsPlugins ?? []),
    {
      name: "quality-extra",
      specifier: "./tools/oxlint/quality-extra/index.ts",
    },
  ],
  ignorePatterns: [
    ...(cloudflare.ignorePatterns ?? []),
    ".agents/**",
    ".next/**",
    "public/**",
    "tools/oxlint/quality-extra/**",
    "next-env.d.ts",
  ],
  rules: {
    ...cloudflare.rules,
    // Storage reads and writes are best-effort. A failure only loses the saved view.
    "no-empty": ["error", { allowEmptyCatch: true }],
    ...Object.fromEntries(nextjsRules().map((rule) => [rule, "error"])),
    "quality-extra/no-module-mocking": "error",
    "quality-extra/no-runtime-typeof": "error",
    "quality-extra/no-shape-in-symbol-names": "error",
    "quality-extra/no-unknown-parameters": "error",
    "quality-extra/require-readable-spacing": "error",
    "quality-extra/require-safety-comment-for-type-assertion": "error",
  },
});
