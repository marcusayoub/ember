import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", ".next-run/**", "out/**", "build/**", "next-env.d.ts", "data/**", "test-data/**", "public/sw.js", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
