import { defineConfig } from "@playwright/test";

// Tests run against a production build: dev-server cold compiles made page loads flaky. Set E2E_URL to use a running server instead.
const external = process.env.E2E_URL;

export default defineConfig({
  testDir: "e2e",
  // Uses the Edge already installed on the machine, so no browser download is needed.
  use: { baseURL: external ?? "http://localhost:3100", channel: "msedge" },
  webServer: external
    ? undefined
    : { command: "npm run build && npx next start -p 3100", env: { NEXT_PUBLIC_INTRO_DEBUG: "1" }, url: "http://localhost:3100", reuseExistingServer: true, timeout: 240_000 },
});
