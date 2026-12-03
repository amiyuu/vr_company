import type {
  ChatMessage,
  ChatRequest,
  ChatResponse,
  ExtractedFact,
  ExtractRequest,
  ExtractResponse,
} from "./chatTypes";

async function postJson<T extends { error?: string }>(
  url: string,
  body: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export async function requestNpcReply(
  npcId: string,
  history: readonly ChatMessage[],
  context: Pick<ChatRequest, "progress" | "today" | "meeting" | "jointMeeting"> = {},
): Promise<string> {
  const body: ChatRequest = {
    npcId,
    history: history.map((m) => ({ speaker: m.speaker, text: m.text })),
    ...context,
  };
  const data = await postJson<ChatResponse>("/api/chat", body);
  if (!data.reply) throw new Error(data.error ?? "empty reply");
  return data.reply;
}

export async function requestExtraction(
  request: ExtractRequest,
): Promise<ExtractedFact[]> {
  const data = await postJson<ExtractResponse>("/api/extract", request);
  return data.found ?? [];
}
