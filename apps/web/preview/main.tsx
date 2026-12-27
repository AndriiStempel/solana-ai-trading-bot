import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Account } from "@/components/account";
import { Bot } from "@/components/bot";
import { History } from "@/components/history";
import { Landing } from "@/components/landing";
import { Market } from "@/components/market";
import { Providers } from "@/components/providers";
import { Settings } from "@/components/settings";
import { Shell } from "@/components/shell";
import { TokenPage } from "@/components/token-page";
import type { Tradable } from "@/lib/tokens";
import { usePathname } from "./shim-navigation";

function App() {
  const path = usePathname();
  useEffect(() => {
    if (path !== "/" || location.hash === "#home") scrollTo(0, 0);
  }, [path]);
  if (path === "/") return <Landing />;
  const token = path.startsWith("/market/") ? (path.slice(8).toUpperCase() as Tradable) : null;
  return (
    <Shell>
      {token ? <TokenPage key={token} sym={token} /> : path === "/account" ? <Account /> : path === "/market" ? <Market /> : path === "/bot" ? <Bot /> : path === "/history" ? <History /> : <Settings />}
    </Shell>
  );
}

createRoot(document.getElementById("root")!).render(<Providers><App /></Providers>);
