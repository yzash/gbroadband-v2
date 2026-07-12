"use client";

import { useEffect, useRef, useState } from "react";
import type { DraftedProposal } from "@/lib/proposals";
import type { ChatEvent } from "@/lib/chatTypes";
import { useRole } from "../RoleContext";
import { useDemoMode } from "../DemoModeContext";
import { useToast } from "../ToastContext";
import { InlineProposalCard } from "./InlineProposalCard";
import type { Role } from "@/lib/types";

interface Msg {
  role: "user" | "assistant";
  content: string;
  grounding?: { label: string; tools: string[]; sql?: string };
  proposal?: DraftedProposal;
  streaming?: boolean;
  mode?: "live" | "canned";
}

const SUGGESTIONS: Record<Role, string[]> = {
  cx_ops: [
    "Which degraded lines are highest churn-risk right now?",
    "Which of these are upstream faults?",
    "Propose a dispatch for the top line.",
    "What's the average MTTR by vendor?",
  ],
  planner: [
    "Which unserved zones score highest with no competitor?",
    "Why this zone?",
    "Propose a build tranche for the top zone.",
  ],
  marketing: [
    "What's our measured lift vs holdout?",
    "Which unserved zones score highest with no competitor?",
    "What's the average MTTR by vendor?",
  ],
};

export function AskChat() {
  const { role } = useRole();
  const { mode } = useDemoMode();
  const { push } = useToast();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setInput("");
    const history: Msg[] = [...messages, { role: "user", content: text }];
    setMessages([...history, { role: "assistant", content: "", streaming: true }]);
    setBusy(true);

    const patchLast = (fn: (m: Msg) => Msg) =>
      setMessages((prev) => {
        const copy = prev.slice();
        copy[copy.length - 1] = fn(copy[copy.length - 1]);
        return copy;
      });

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: history.map((m) => ({ role: m.role, content: m.content })),
          role,
          mode,
        }),
      });
      if (!res.body) throw new Error("no stream");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as ChatEvent;
          if (ev.type === "token") patchLast((m) => ({ ...m, content: m.content + ev.text }));
          else if (ev.type === "grounding")
            patchLast((m) => ({ ...m, grounding: { label: ev.label, tools: ev.tools, sql: ev.sql } }));
          else if (ev.type === "proposal") patchLast((m) => ({ ...m, proposal: ev.draft }));
          else if (ev.type === "mode") patchLast((m) => ({ ...m, mode: ev.mode }));
          else if (ev.type === "fallback")
            push("Gemini unavailable — falling back to cached response", "warn");
          else if (ev.type === "error") push("Chat error: " + ev.message, "warn");
        }
      }
      patchLast((m) => ({ ...m, streaming: false }));
    } catch {
      patchLast((m) => ({ ...m, streaming: false, content: m.content || "Something went wrong." }));
      push("Chat request failed", "warn");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* GE panel */}
      <div className="ge-surface mx-auto flex h-full w-full max-w-3xl flex-col px-6 py-6">
        <GeHeader />

        <div ref={scrollRef} className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <Welcome suggestions={SUGGESTIONS[role]} onPick={send} />
          ) : (
            messages.map((m, i) => <Bubble key={i} msg={m} />)
          )}
        </div>

        {/* Suggested prompts (always available) */}
        {messages.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {SUGGESTIONS[role].map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                disabled={busy}
                className="ge-bubble border border-[#dadce0] px-3 py-1 text-xs text-[#1a73e8] hover:bg-[#f8fbff] disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="mt-3 flex items-center gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about the broadband network…"
            className="ge-bubble flex-1 border border-[#dadce0] px-4 py-2.5 text-sm text-[#202124] outline-none focus:border-[#1a73e8]"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="ge-bubble px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
            style={{ background: "#1a73e8" }}
          >
            Ask
          </button>
        </form>

        <p className="mt-3 text-center text-[10px] leading-relaxed text-[#5f6368]">
          Gemini Enterprise surface · illustrative — production runs on Gemini
          Enterprise + GEAP.
        </p>
      </div>
    </div>
  );
}

function GeHeader() {
  return (
    <div className="flex items-center gap-2.5">
      <FourDot />
      <div>
        <div className="text-sm font-medium text-[#202124]">Ask Gemini</div>
        <div className="text-[11px] text-[#5f6368]">Grounded on the SDAL database</div>
      </div>
    </div>
  );
}

function FourDot() {
  const dots = ["#4285F4", "#EA4335", "#FBBC05", "#34A853"];
  return (
    <div className="grid grid-cols-2 gap-0.5">
      {dots.map((c, i) => (
        <span key={i} className="h-2 w-2 rounded-full" style={{ background: c }} />
      ))}
    </div>
  );
}

function Welcome({
  suggestions,
  onPick,
}: {
  suggestions: string[];
  onPick: (s: string) => void;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <FourDot />
      <h2 className="mt-3 text-lg font-medium text-[#202124]">
        What would you like to know?
      </h2>
      <p className="mt-1 max-w-sm text-sm text-[#5f6368]">
        I answer only from the SDAL database and can draft actions for you to
        approve.
      </p>
      <div className="mt-5 flex w-full max-w-md flex-col gap-2">
        {suggestions.map((s) => (
          <button
            key={s}
            onClick={() => onPick(s)}
            className="ge-bubble border border-[#dadce0] px-4 py-2.5 text-left text-sm text-[#202124] hover:bg-[#f8fbff]"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function Bubble({ msg }: { msg: Msg }) {
  if (msg.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="ge-bubble max-w-[80%] bg-[#1a73e8] px-4 py-2.5 text-sm text-white">
          {msg.content}
        </div>
      </div>
    );
  }
  return (
    <div className="flex justify-start">
      <div className="max-w-[88%]">
        <div className="ge-bubble whitespace-pre-wrap bg-[#f1f3f4] px-4 py-2.5 text-sm text-[#202124]">
          {msg.content}
          {msg.streaming && <span className="ml-0.5 inline-block animate-pulse">▋</span>}
        </div>
        {msg.grounding && !msg.streaming && <Grounding grounding={msg.grounding} mode={msg.mode} />}
        {msg.proposal && <InlineProposalCard draft={msg.proposal} />}
      </div>
    </div>
  );
}

function Grounding({
  grounding,
  mode,
}: {
  grounding: { label: string; tools: string[]; sql?: string };
  mode?: "live" | "canned";
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1.5 pl-1">
      <div className="flex items-center gap-2 text-[10px] text-[#5f6368]">
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#34A853]" />
        <span>grounded on: {grounding.label}</span>
        {mode && (
          <span className="uppercase tracking-wide text-[#9aa0a6]">· {mode}</span>
        )}
        {grounding.sql && (
          <button onClick={() => setOpen((o) => !o)} className="text-[#1a73e8] hover:underline">
            {open ? "hide SQL" : "show SQL"}
          </button>
        )}
      </div>
      {grounding.sql && open && (
        <pre className="mt-1 overflow-x-auto border border-[#e8eaed] bg-white px-2 py-1.5 text-[10px] text-[#202124]">
          {grounding.sql}
        </pre>
      )}
    </div>
  );
}
