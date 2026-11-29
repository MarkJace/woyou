import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["woyou/static/vendor/**", "node_modules/**"] },
  js.configs.recommended,
  {
    files: ["woyou/static/js/**/*.js"],
    languageOptions: {
      sourceType: "module",
      globals: { ...globals.browser, structuredClone: "readonly" },
    },
    rules: {
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "no-empty": "off",
    },
  },
  {
    files: ["tests/**/*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.node, structuredClone: "readonly" },
    },
    rules: { "no-unused-vars": "off" },
  },
];
