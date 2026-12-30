import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Account } from "@/components/account";
import { Fresh } from "@/components/fresh";
import { History } from "@/components/history";
import { Landing } from "@/components/landing";
import { Overview } from "@/components/overview";
import { Providers, type AskClaude } from "@/components/providers";
import { Example } from "@/components/example";
import { Results } from "@/components/results";
import { Settings } from "@/components/settings";
import { Shell } from "@/components/shell";
import { Terminal } from "@/components/terminal";
import { usePathname } from "./shim-navigation";

type Sample = { json(input: string, opts?: { cache?: boolean }): Promise<unknown> };
declare global {
  interface Window {
    claude?: { use(name: "sample"): Promise<Sample | null> };
  }
}

const PAGES: Record<string, () => React.JSX.Element> = { "/overview": Overview, "/terminal": Terminal, "/fresh": Fresh, "/account": Account, "/results": () => <><Example /><Results /></>, "/history": History, "/settings": Settings };

function App() {
  const path = usePathname();
  useEffect(() => {
    if (path !== "/" || location.hash === "#home") scrollTo(0, 0);
  }, [path]);
  if (path === "/") return <Landing />;
  const Page = PAGES[path];
  return <Shell><Page key={path} /></Shell>;
}

function Root() {
  const [ask, setAsk] = useState<AskClaude | null>(null);
  useEffect(() => {
    window.claude?.use("sample").then((s) => s && setAsk(() => (prompt: string) => s.json(prompt, { cache: false })), () => {});
  }, []);
  return <Providers framed ask={ask}><App /></Providers>;
}

createRoot(document.getElementById("root")!).render(<Root />);
