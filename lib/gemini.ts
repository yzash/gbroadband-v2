import "server-only";
import {
  GoogleGenerativeAI,
  SchemaType,
  type FunctionDeclaration,
  type Content,
} from "@google/generative-ai";
import { geminiModel } from "./config";
import { SYSTEM_PROMPT } from "./schemaDoc";
import { callTool } from "./tools";
import type { ChatEvent, ChatMessage } from "./chatTypes";
import type { DraftedProposal } from "./proposals";

const FUNCTIONS: FunctionDeclaration[] = [
  {
    name: "query_queue",
    description: "The ranked intervention queue of degraded lines.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        vip_only: { type: SchemaType.BOOLEAN },
        fix_type: { type: SchemaType.STRING, enum: ["on_site", "upstream"], format: "enum" },
        vendor_name: { type: SchemaType.STRING },
        limit: { type: SchemaType.NUMBER },
      },
    },
  },
  {
    name: "get_line",
    description: "Full detail and score decomposition for one line.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: { line_id: { type: SchemaType.NUMBER } },
      required: ["line_id"],
    },
  },
  {
    name: "get_cabinet",
    description: "A cabinet's degraded lines.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: { cabinet_id: { type: SchemaType.NUMBER } },
      required: ["cabinet_id"],
    },
  },
  {
    name: "query_zones",
    description: "Ranked unserved build-target zones.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        no_competitor: { type: SchemaType.BOOLEAN },
        include_suppressed: { type: SchemaType.BOOLEAN },
        limit: { type: SchemaType.NUMBER },
      },
    },
  },
  {
    name: "draft_proposal",
    description:
      "Draft an action proposal card (dispatch/notify_credit/build_tranche). Cannot execute; the human approves in the UI.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        kind: { type: SchemaType.STRING },
        target_ref: {
          type: SchemaType.STRING,
          description: "e.g. line:773, cabinet:19, zone:36",
        },
      },
      required: ["kind", "target_ref"],
    },
  },
  {
    name: "run_sql",
    description:
      "Read-only SELECT for open-ended analytics the fixed tools can't serve. Single statement.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: { query: { type: SchemaType.STRING } },
      required: ["query"],
    },
  },
];

function toContents(messages: ChatMessage[]): Content[] {
  return messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
}

function groundingLabel(tools: string[]): string {
  const hhmm = new Date().toLocaleTimeString("en-PH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (tools.includes("run_sql")) return `SQL query · ${hhmm}`;
  if (tools.includes("query_zones")) return `zone scores · ${hhmm}`;
  if (tools.includes("query_queue")) return `queue snapshot · ${hhmm}`;
  if (tools.length) return `${tools[0]} · ${hhmm}`;
  return `model knowledge · ${hhmm}`;
}

// Runs the tool-calling loop live against Gemini, emitting ChatEvents.
export async function runLiveChat(
  messages: ChatMessage[],
  emit: (e: ChatEvent) => void,
): Promise<void> {
  const key = process.env.GEMINI_API_KEY!;
  const genAI = new GoogleGenerativeAI(key);
  const model = genAI.getGenerativeModel({
    model: geminiModel(),
    systemInstruction: SYSTEM_PROMPT,
    tools: [{ functionDeclarations: FUNCTIONS }],
  });

  const history = toContents(messages.slice(0, -1));
  const last = messages[messages.length - 1];
  const chat = model.startChat({ history });

  const toolsUsed: string[] = [];
  let lastSql: string | undefined;
  let proposalDraft: DraftedProposal | undefined;

  let result = await chat.sendMessage(last.content);
  const MAX_TURNS = 5;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const calls = result.response.functionCalls();
    if (!calls || calls.length === 0) break;

    const responses = [];
    for (const call of calls) {
      toolsUsed.push(call.name);
      const output = callTool(call.name, (call.args ?? {}) as Record<string, unknown>);
      if (call.name === "run_sql" && output && typeof output === "object" && "sql" in output) {
        lastSql = (output as { sql?: string }).sql;
      }
      if (call.name === "draft_proposal" && output && typeof output === "object" && "kind" in output) {
        proposalDraft = output as DraftedProposal;
      }
      responses.push({
        functionResponse: { name: call.name, response: { result: output } },
      });
    }
    result = await chat.sendMessage(responses);
  }

  emit({ type: "grounding", label: groundingLabel(toolsUsed), tools: [...new Set(toolsUsed)], sql: lastSql });

  const text = result.response.text() || "I couldn't find an answer in the data.";
  // Stream the final text in word chunks for a live typing feel.
  const chunks = text.match(/\S+\s*/g) ?? [text];
  for (const c of chunks) emit({ type: "token", text: c });

  if (proposalDraft) emit({ type: "proposal", draft: proposalDraft });
  emit({ type: "done" });
}
