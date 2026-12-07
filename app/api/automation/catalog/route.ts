import { automation } from "@/server/automation/http";
import { automationCatalog } from "@/server/automation/entry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = automation(({ userId }) => automationCatalog(userId), { limit: "autocat" });
