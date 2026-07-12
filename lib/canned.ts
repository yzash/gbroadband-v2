import "server-only";
import fs from "fs";
import path from "path";
import { draft_proposal } from "./tools";
import type { ChatEvent } from "./chatTypes";
import type { DraftedProposal } from "./proposals";

interface CannedEntry {
  id: string;
  keywords: string[];
  grounding: string;
  tool?: string;
  proposalTarget?: string;
  answer: string;
}
interface CannedFile {
  entries: CannedEntry[];
  fallback: { grounding: string; answer: string };
}

let cache: CannedFile | null = null;
function load(): CannedFile {
  if (cache) return cache;
  const p = path.join(process.cwd(), "data", "canned.json");
  cache = JSON.parse(fs.readFileSync(p, "utf-8")) as CannedFile;
  return cache;
}

// Fuzzy match: score entries by keyword-phrase and token overlap.
function bestMatch(prompt: string): CannedEntry | null {
  const q = prompt.toLowerCase();
  const qTokens = new Set(q.split(/[^a-z0-9]+/).filter((t) => t.length > 2));
  const file = load();
  let best: { entry: CannedEntry; score: number } | null = null;

  for (const entry of file.entries) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (q.includes(kw)) score += 3 + kw.split(" ").length; // phrase hit
      const kwTokens = kw.split(" ");
      const overlap = kwTokens.filter((t) => qTokens.has(t)).length;
      score += overlap;
    }
    if (!best || score > best.score) best = { entry, score };
  }
  if (best && best.score >= 3) return best.entry;
  return null;
}

export async function runCannedChat(
  prompt: string,
  emit: (e: ChatEvent) => void,
  opts: { delayMs?: number } = {},
): Promise<void> {
  const file = load();
  const match = bestMatch(prompt);
  const grounding = match ? match.grounding : file.fallback.grounding;
  const answer = match ? match.answer : file.fallback.answer;
  const delay = opts.delayMs ?? 18;

  const hhmm = new Date().toLocaleTimeString("en-PH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  emit({
    type: "grounding",
    label: `${grounding} · ${hhmm}`,
    tools: match?.tool ? [match.tool] : [],
  });

  const chunks = answer.match(/\S+\s*|\n/g) ?? [answer];
  for (const c of chunks) {
    emit({ type: "token", text: c });
    if (delay) await new Promise((r) => setTimeout(r, delay));
  }

  if (match?.proposalTarget) {
    const kind = match.proposalTarget.startsWith("zone:")
      ? "build_tranche"
      : match.proposalTarget.startsWith("cabinet:")
        ? "dispatch"
        : "dispatch";
    const draft = draft_proposal(kind, match.proposalTarget);
    if (draft && "kind" in draft) {
      emit({ type: "proposal", draft: draft as DraftedProposal });
    }
  }

  emit({ type: "done" });
}
