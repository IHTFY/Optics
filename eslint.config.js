import { defineConfig, includeIgnoreFile } from "eslint/config";
import js from "@eslint/js";
import { configs as sonarjsConfigs } from "eslint-plugin-sonarjs";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import { fileURLToPath } from "node:url";
import ts from "typescript-eslint";

const gitignorePath = fileURLToPath(new URL("./.gitignore", import.meta.url));

const TS_NOCHECK_FILES = [
  "e2e/ads.spec.js",
  "e2e/engine.spec.js",
  "e2e/gameplay.spec.js",
  "e2e/icon.spec.js",
  "e2e/percentages.spec.js",
  "e2e/polish.spec.js",
  "e2e/regrab.spec.js",
  "e2e/stale-draw.spec.js",
  "e2e/tap-response.spec.js",
  "e2e/verdict-ring.spec.js",
  "scripts/icons.mjs",
  "src/App.svelte",
  "src/components/Card.svelte",
  "src/components/Help.svelte",
  "src/components/OrderToggle.svelte",
  "src/components/Wedge.svelte",
  "src/contrast.test.js",
  "src/lib/ads.js",
  "src/lib/ads.test.js",
  "src/lib/art.js",
  "src/lib/card.js",
  "src/lib/colors.js",
  "src/lib/game.svelte.js",
  "src/lib/motion.js",
  "src/lib/order.js",
  "src/lib/quantize.js",
  "src/lib/quantize.test.js",
  "src/lib/rng.js",
  "src/main.js",
];

const SVELTE_NOCHECK_FILES = [
  "src/App.svelte",
  "src/components/Card.svelte",
  "src/components/Help.svelte",
  "src/components/OrderToggle.svelte",
  "src/components/Wedge.svelte",
];

export default defineConfig(
  includeIgnoreFile(gitignorePath),
  js.configs.recommended,
  ...ts.configs.strictTypeChecked,
  ...svelte.configs.recommended,
  sonarjsConfigs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: [".svelte"],
      },
    },
    rules: {
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { allowDefaultCaseForExhaustiveSwitch: false, requireDefaultForNonUnion: true },
      ],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "as", objectLiteralTypeAssertions: "never" },
      ],
      complexity: ["error", 6],
      "max-depth": ["error", 2],
      "no-nested-ternary": "error",
      "sonarjs/cognitive-complexity": ["error", 6],
    },
  },
  {
    files: ["src/**/*.js", "src/**/*.svelte"],
    languageOptions: { globals: globals.browser },
  },
  {
    // Vitest unit tests run in Node and exercise browser-facing modules.
    files: ["src/**/*.test.js"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ["*.js"],
    languageOptions: { globals: globals.node },
  },
  {
    // Node scripts and Playwright tests that run page.evaluate() callbacks in the browser.
    files: ["scripts/**/*.mjs", "e2e/**/*.js"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.js"],
    languageOptions: { parserOptions: { parser: ts.parser } },
  },
  {
    // ban-ts-comment does not inspect comments inside Svelte <script> blocks, so no-warning-comments blocks @ts-nocheck.
    files: ["**/*.svelte"],
    rules: {
      "no-warning-comments": ["error", { terms: ["@ts-nocheck"], location: "anywhere" }],
    },
  },
  {
    // Misfires on Svelte 5 {@render snippet()} calls in these two components.
    files: ["src/components/Help.svelte", "src/components/Wedge.svelte"],
    rules: {
      "sonarjs/no-use-of-empty-return-value": "off",
    },
  },
  {
    // A test reads what it just built: a `!` on a missing value fails the test on the next line.
    files: ["src/**/*.test.js", "e2e/**/*.spec.js"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
  {
    // Existing checkJs exceptions with @ts-nocheck headers, tracked in #59.
    files: TS_NOCHECK_FILES,
    rules: {
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-nocheck": "allow-with-description", minimumDescriptionLength: 10 },
      ],
    },
  },
  {
    // Existing Svelte checkJs exceptions with @ts-nocheck headers, tracked in #59.
    files: SVELTE_NOCHECK_FILES,
    rules: {
      "no-warning-comments": "off",
    },
  },
  // Existing strict-lint exceptions, tracked in #59.
  {
    files: ["e2e/ads.spec.js"],
    rules: {
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "sonarjs/no-fixed-wait-in-tests": "off",
      "sonarjs/no-skipped-tests": "off",
    },
  },
  {
    files: ["e2e/engine.spec.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "max-depth": "off",
      "sonarjs/reduce-initial-value": "off",
    },
  },
  {
    files: ["e2e/gameplay.spec.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "complexity": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/no-alphabetical-sort": "off",
      "sonarjs/no-fixed-wait-in-tests": "off",
      "sonarjs/no-skipped-tests": "off",
    },
  },
  {
    files: ["e2e/icon.spec.js"],
    rules: {
      "@typescript-eslint/restrict-plus-operands": "off",
      "max-depth": "off",
      "sonarjs/cognitive-complexity": "off",
    },
  },
  {
    files: ["e2e/percentages.spec.js"],
    rules: {
      "@typescript-eslint/no-base-to-string": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "no-irregular-whitespace": "off",
      "sonarjs/no-fixed-wait-in-tests": "off",
    },
  },
  {
    files: ["e2e/polish.spec.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "max-depth": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/no-skipped-tests": "off",
    },
  },
  {
    files: ["e2e/regrab.spec.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/unbound-method": "off",
      "sonarjs/no-fixed-wait-in-tests": "off",
    },
  },
  {
    files: ["e2e/stale-draw.spec.js"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/unbound-method": "off",
    },
  },
  {
    files: ["e2e/tap-response.spec.js"],
    rules: {
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/unbound-method": "off",
    },
  },
  {
    files: ["e2e/verdict-ring.spec.js"],
    rules: {
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unsafe-unary-minus": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "complexity": "off",
      "max-depth": "off",
      "no-nested-ternary": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/no-nested-conditional": "off",
    },
  },
  {
    files: ["scripts/icons.mjs"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "complexity": "off",
      "max-depth": "off",
      "sonarjs/cognitive-complexity": "off",
    },
  },
  {
    files: ["src/App.svelte"],
    rules: {
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-misused-promises": "off",
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unused-expressions": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "complexity": "off",
      "max-depth": "off",
      "no-nested-ternary": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/different-types-comparison": "off",
      "sonarjs/no-nested-conditional": "off",
    },
  },
  {
    files: ["src/components/Card.svelte"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "svelte/require-each-key": "off",
    },
  },
  {
    files: ["src/components/Help.svelte"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "svelte/no-unused-svelte-ignore": "off",
    },
  },
  {
    files: ["src/components/OrderToggle.svelte"],
    rules: {
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
    },
  },
  {
    files: ["src/components/Wedge.svelte"],
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "complexity": "off",
      "no-nested-ternary": "off",
      "sonarjs/no-nested-conditional": "off",
    },
  },
  {
    files: ["src/contrast.test.js"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "sonarjs/prefer-regexp-exec": "off",
    },
  },
  {
    files: ["src/lib/ads.js"],
    rules: {
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "complexity": "off",
      "max-depth": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/no-inverted-boolean-check": "off",
    },
  },
  {
    files: ["src/lib/ads.test.js"],
    rules: {
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
    },
  },
  {
    files: ["src/lib/art.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/switch-exhaustiveness-check": "off",
      "complexity": "off",
      "max-depth": "off",
      "no-nested-ternary": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/no-all-duplicated-branches": "off",
      "sonarjs/no-identical-expressions": "off",
      "sonarjs/no-nested-conditional": "off",
    },
  },
  {
    files: ["src/lib/card.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
    },
  },
  {
    files: ["src/lib/colors.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
    },
  },
  {
    files: ["src/lib/game.svelte.js"],
    rules: {
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "sonarjs/argument-type": "off",
      "svelte/prefer-svelte-reactivity": "off",
    },
  },
  {
    files: ["src/lib/motion.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
    },
  },
  {
    files: ["src/lib/order.js"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "sonarjs/cognitive-complexity": "off",
    },
  },
  {
    files: ["src/lib/quantize.js"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "max-depth": "off",
      "sonarjs/cognitive-complexity": "off",
    },
  },
  {
    files: ["src/lib/quantize.test.js"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
    },
  },
  {
    files: ["src/lib/rng.js"],
    rules: {
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-plus-operands": "off",
      "sonarjs/pseudo-random": "off",
    },
  },
  {
    files: ["src/main.js"],
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
    },
  },
);
