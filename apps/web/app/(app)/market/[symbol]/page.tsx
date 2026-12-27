import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TokenPage } from "@/components/token-page";
import { MARKET, type Tradable } from "@/lib/tokens";

type Props = { params: Promise<{ symbol: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => MARKET.map((s) => ({ symbol: s.toLowerCase() }));
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await params).symbol.toUpperCase() });

export default async function Page({ params }: Props) {
  const sym = (await params).symbol.toUpperCase() as Tradable;
  if (!MARKET.includes(sym)) notFound();
  return <TokenPage key={sym} sym={sym} />;
}
