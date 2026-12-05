import { defineConfig, devices } from "@playwright/test";

// URL da interface atividade/ publicada pelo compose.yml desta pasta (porta 18081).
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:18081";

export default defineConfig({
  testDir: "./tests",
  // Um único worker: todos os testes compartilham o mesmo banco isolado,
  // que é restaurado antes de cada teste.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
