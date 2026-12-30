import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 3,
  use: { baseURL: "http://localhost:3100", locale: "uk-UA", httpCredentials: { username: "e2e", password: "e2e" }, trace: "retain-on-failure", launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 780 } } },
  ],
  webServer: { command: "npx next start -p 3100", env: { MARKET: "off", SITE_PASSWORD: "e2e" }, port: 3100, reuseExistingServer: !process.env.CI },
});
