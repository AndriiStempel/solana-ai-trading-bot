import type { Metadata } from "next";
import { DevnetPage } from "@/components/devnet";

export const metadata: Metadata = { title: "Test vault" };

export default function Page() {
  return <DevnetPage />;
}
