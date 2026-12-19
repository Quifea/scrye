import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  { ignores: ["dist", "dist-demo", "coverage", "src-tauri/target", "src-tauri/gen", "design"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
  },
  { files: ["src/**/*.tsx"], ...reactHooks.configs.flat.recommended },
  {
    // Keep core independent of React, Tauri, and browser APIs.
    files: ["src/core/**/*.ts"],
    ignores: ["src/core/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: ["react", "react-*", "@tauri-apps/*", "../storage/*", "../ui/*"] },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length>0]",
          message: "core/ içinde new Date(...) yok; date.ts yardımcılarını kullan.",
        },
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='parse']",
          message: "Date.parse yok; parseIsoDate kullan.",
        },
        {
          selector: "CallExpression[callee.name='parseFloat']",
          message: "Para için float yok; parseMoney kullan.",
        },
      ],
    },
  },
);
