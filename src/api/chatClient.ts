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
  return (await requestNpcReplyDetail(npcId, history, context)).reply;
}

/** NPCの返答と、定型の返答に差し替えたかどうか（合同会議の行動ログ用） */
export async function requestNpcReplyDetail(
  npcId: string,
  history: readonly ChatMessage[],
  context: Pick<ChatRequest, "progress" | "today" | "meeting" | "jointMeeting"> = {},
): Promise<{ reply: string; usedFallback: boolean }> {
  const body: ChatRequest = {
    npcId,
    history: history.map((m) => ({ speaker: m.speaker, text: m.text })),
    ...context,
  };
  const data = await postJson<ChatResponse>("/api/chat", body);
  if (!data.reply) throw new Error(data.error ?? "empty reply");
  return { reply: data.reply, usedFallback: data.usedFallback === true };
}

export async function requestExtraction(
  request: ExtractRequest,
): Promise<ExtractedFact[]> {
  const data = await postJson<ExtractResponse>("/api/extract", request);
  return data.found ?? [];
}
