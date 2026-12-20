// ===== playwright.config.ts =====
// Runs the design tests (e2e/) in real browsers, at the sizes people use Agave:
//     iPhone small       the narrowest phone (320 wide), where things break first
//     iPhone             a regular iPhone
//     iPad mini          held upright: gets the phone layout, tabs and all
//     iPad               held upright: just wide enough for the menu down the side
//     iPad sideways      lying flat on the bar
//     Web                a computer
// iPhones and iPads use WebKit, the engine inside Safari and the iPhone app. Web uses Chromium (Chrome).
// FIXME: these are browsers at iPhone and iPad sizes, not the app itself. The notch, the
// keyboard and the camera still need a look on a real phone.
//
//     npm run test:ux                          everything
//     npm run test:ux -- --project="iPhone"    one device
//     npm run test:ux -- --ui                  watch it happen

import { defineConfig, devices } from "@playwright/test";

const PORT = 5199;      // not 5173, so `npm run dev` can stay open
const BUILD = "node_modules/.cache/ux-build";
const address = "http://localhost:" + PORT;

export default defineConfig({
    testDir: "./e2e",
    testMatch: "*.e2e.ts",          // not .test.ts: Vitest would try to run those
    outputDir: "./test-results",
    fullyParallel: true,
    reporter: [["list"], ["html", { open: "never" }]],
    use: { baseURL: address, locale: "en-US", serviceWorkers: "block", screenshot: "only-on-failure", trace: "retain-on-failure" },
    projects: [
        { name: "iPhone small", use: { ...devices["iPhone SE"] } },
        { name: "iPhone", use: { ...devices["iPhone 15"] } },
        { name: "iPad mini", use: { ...devices["iPad Mini"] } },
        { name: "iPad", use: { ...devices["iPad (gen 7)"] } },
        { name: "iPad sideways", use: { ...devices["iPad (gen 7) landscape"] } },
        { name: "Web", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }
    ],
    webServer: {
        // Built first: it opens far faster than the live-reloading copy, and it's what people get.
        // Into its own folder, never dist/, which could end up in the iPhone app
        command: `npx vite build --outDir ${BUILD} --emptyOutDir && npx vite preview --outDir ${BUILD} --port ${PORT} --strictPort`,
        url: address,
        // Blank on purpose, over anything in .env.local: the tests never touch real accounts or data
        env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "", VITE_GOOGLE_MAPS_KEY: "" }
    }
});
