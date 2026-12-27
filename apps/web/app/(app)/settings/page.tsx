import type { Metadata } from "next";
import { Settings } from "@/components/settings";

export const metadata: Metadata = { title: "Налаштування" };

export default function Page() {
  return <Settings />;
}
