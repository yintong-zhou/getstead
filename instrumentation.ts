import type { Instrumentation } from "next";

// At startup, say clearly when security emails are off. Variable names only, never their values.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { missingNotifyConfig } = await import("./server/notify/client.ts");
  const missing = missingNotifyConfig();
  if (missing.length) console.warn(`notify-flow is not configured, security emails are off. Set: ${missing.join(", ")}`);
}

// Errors thrown by pages, server components and the auth routes (API routes behind api() catch and
// log their own). Only the error class and the route pattern are stored, never the message.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordEvent } = await import("./server/admin/logs.ts");
  await recordEvent({
    kind: "ERROR",
    code: error instanceof Error ? error.name : "unknown",
    route: context.routePath,
    method: request.method,
  });
};
