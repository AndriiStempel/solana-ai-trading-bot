import type { Metadata } from "next";
import { Bot } from "@/components/bot";

export const metadata: Metadata = { title: "Бот" };

export default function Page() {
  return <Bot />;
}
