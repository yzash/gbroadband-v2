import type { DraftedProposal } from "./proposals";

export type ChatEvent =
  | { type: "token"; text: string }
  | { type: "grounding"; label: string; tools: string[]; sql?: string }
  | { type: "proposal"; draft: DraftedProposal }
  | { type: "mode"; mode: "live" | "canned" }
  | { type: "fallback"; reason: string }
  | { type: "error"; message: string }
  | { type: "done" };

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}
