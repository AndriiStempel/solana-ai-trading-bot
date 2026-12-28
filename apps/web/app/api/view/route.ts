import { live } from "@/lib/server/live";

export const dynamic = "force-dynamic";
export const GET = () => Response.json(live().view());
