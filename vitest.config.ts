import { defineConfig } from "vitest/config";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";

export default defineConfig({
  plugins: [tanstackStart({ srcDirectory: "src/client", spa: { enabled: true } })],
  test: {
    server: { deps: { inline: [/@tanstack\/.*start/] } },
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
  },
});
