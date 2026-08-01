import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

/**
 * ESLint flat config.
 *
 * `next lint` is deprecated in Next 15 and removed in Next 16 — running it now
 * drops into an interactive "how would you like to configure ESLint?" prompt,
 * which means it does nothing in CI and nothing in a non-TTY shell. The project
 * had no ESLint config file at all, so there was effectively no lint step.
 *
 * `eslint-config-next` still ships only legacy (.eslintrc-style) config, so
 * FlatCompat translates it into the flat format ESLint 9 requires.
 */
const compat = new FlatCompat({
  baseDirectory: dirname(fileURLToPath(import.meta.url)),
});

export default [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "public/**",
      // Standalone operational scripts (node .mjs, run by hand, not bundled).
      "scripts/**",
      // Vendored design-system export, not our source.
      "Fenrix sports design system/**",
      "*.config.mjs",
      "*.config.ts",
    ],
  },

  ...compat.extends("next/core-web-vitals", "next/typescript"),

  {
    rules: {
      // Deliberate: `any` is used in a handful of injected-Supabase-client
      // seams where typing to one client would defeat the injection. Warn so
      // new ones are visible, rather than error so the whole lint step fails.
      "@typescript-eslint/no-explicit-any": "warn",
      // Same reasoning — surfaces genuinely dead code without blocking a build.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
      // 36 raw <img> tags are a real perf finding (tracked as T10 in
      // FENRIX_AUDIT.md), but they are not correctness bugs — flag, don't fail.
      "@next/next/no-img-element": "warn",
    },
  },

  {
    // Test files legitimately reach for loose typing when building fixtures.
    files: ["**/*.test.ts", "**/*.test.tsx"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
];
