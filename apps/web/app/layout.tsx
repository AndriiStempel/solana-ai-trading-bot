import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/fira-sans-condensed/400.css";
import "@fontsource/fira-sans-condensed/600.css";
import "@fontsource/fira-sans-condensed/700.css";
import "@fontsource-variable/unbounded";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: { default: "AI Trading Bot", template: "%s · AI Trading Bot" },
  description: "A terminal that scans 200 Solana pairs and trades virtual money at real prices.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#130e1a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers hosted={!!(process.env.VERCEL || process.env.HOSTED)}>{children}</Providers>
      </body>
    </html>
  );
}
