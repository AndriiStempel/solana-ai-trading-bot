// Builds dist/preview: the same components as the Next.js app as a static page that plays public/snapshot.json.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
<meta name="claude:search" content="Trading terminal for Solana, similar in density to an exchange screen. Plays a recording of real prices for 200 pairs while a bot trades in Paper Trading mode. Shows candlestick charts with indicators and AI marks, estimated market depth, a radar map of all pairs, open positions, a decision log, a vault with deposits and withdrawals, and a backtest against holding SOL. Dark aubergine theme with peach and violet, in Ukrainian and English.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fira+Sans+Condensed:wght@400;600;700&family=Unbounded:wght@400..600&display=swap">
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>
`,
);
for (const f of ["snapshot.json", "experiment.json", "window-shorts.json"]) copyFileSync(`public/${f}`, `dist/preview/${f}`);
