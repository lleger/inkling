import type { KnipConfig } from "knip";

const config: KnipConfig = {
  entry: ["src/client/router.tsx", "src/**/*.test.{ts,tsx}", "scripts/*.mjs", "*.config.ts"],
  project: ["src/**/*.{ts,tsx}", "scripts/*.mjs", "*.config.ts"],
  ignoreIssues: {
    "src/client/routes/**/*.{ts,tsx}": ["exports"],
  },
  ignoreDependencies: [
    // Referenced from src/client/index.css via `@import "tailwindcss"`.
    "tailwindcss",
  ],
};

export default config;
