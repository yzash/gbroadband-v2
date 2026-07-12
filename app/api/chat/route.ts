import { NextRequest } from "next/server";
import { runLiveChat } from "@/lib/gemini";
import { runCannedChat } from "@/lib/canned";
import { liveKeyAvailable, defaultDemoMode } from "@/lib/config";
import type { ChatEvent, ChatMessage } from "@/lib/chatTypes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LIVE_TIMEOUT_MS = 22000;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const messages: ChatMessage[] = Array.isArray(body.messages) ? body.messages : [];
  const requestedMode: "live" | "canned" =
    body.mode === "live" ? "live" : body.mode === "canned" ? "canned" : defaultDemoMode();
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const prompt = lastUser?.content ?? "";

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let emittedToken = false;
      const emit = (e: ChatEvent) => {
        if (e.type === "token") emittedToken = true;
        controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      };

      const useLive = requestedMode === "live" && liveKeyAvailable();
      emit({ type: "mode", mode: useLive ? "live" : "canned" });

      try {
        if (useLive) {
          await Promise.race([
            runLiveChat(messages, emit),
            new Promise((_, rej) =>
              setTimeout(() => rej(new Error("gemini timeout")), LIVE_TIMEOUT_MS),
            ),
          ]);
        } else {
          await runCannedChat(prompt, emit);
        }
      } catch (err) {
        const reason = (err as Error).message || "live request failed";
        if (!emittedToken) {
          // Graceful fallback to cached response (§7).
          emit({ type: "fallback", reason });
          try {
            await runCannedChat(prompt, emit);
          } catch {
            emit({ type: "error", message: "chat failed" });
            emit({ type: "done" });
          }
        } else {
          emit({ type: "error", message: reason });
          emit({ type: "done" });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-cache, no-transform",
    },
  });
}
