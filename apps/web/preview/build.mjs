// Builds dist/preview/index.html: the same components as the Next.js app in one static file.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

mkdirSync("dist/preview", { recursive: true });
const { outputFiles } = await build({
  entryPoints: ["preview/main.tsx"],
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  target: "es2022",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "@": ".", "next/link": "./preview/shim-link.tsx", "next/navigation": "./preview/shim-navigation.ts" },
});
execFileSync("npx", ["@tailwindcss/cli", "-i", "app/globals.css", "-o", "dist/preview/app.css", "--minify"], { stdio: "inherit" });
const css = readFileSync("dist/preview/app.css", "utf8");
const js = outputFiles[0].text.replaceAll("</script", "<\\/script");
writeFileSync(
  "dist/preview/index.html",
  `<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8">
<title>AI Trading Bot</title>
<meta name="claude:search" content="Interactive demo of a Solana AI trading bot web app in Ukrainian and English. Shows a personal vault account with balance, chart, deposit and withdrawal steps, a token market with candlesticks, bot limits and decision feed, and transaction history. Dark theme with violet accent. All data is invented; no blockchain is used.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Onest:wght@400..700&display=swap">
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>
`,
);
