import type { Metadata } from "next";
import { Account } from "@/components/account";

export const metadata: Metadata = { title: "Сейф" };

export default function Page() {
  return <Account />;
}
