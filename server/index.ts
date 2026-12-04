import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type {
  ChatMessage,
  ChatRequest,
  ChatResponse,
  ExtractRequest,
  ExtractResponse,
  JointMeetingContext,
  MeetingContext,
} from "../src/api/chatTypes.ts";
import { PERSONAS } from "./data/npcPersonas.ts";
import { generateNpcReply } from "./npcReply.ts";
import { extractFacts } from "./extract.ts";

try {
  // ENV_FILE で別の設定ファイルを指定できる（例：ENV_FILE=.env.gemini でAIモデルを比較する）
  process.loadEnvFile(process.env.ENV_FILE ?? ".env");
} catch {
  // 設定ファイルが無い場合は既定値（ローカルのOllama）を使う
}

const PORT = Number(process.env.PORT ?? 8787);
const MAX_HISTORY = 20;
const MAX_TEXT_LENGTH = 500;

function sendJson(
  res: ServerResponse,
  status: number,
  body: ChatResponse | ExtractResponse,
) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}

function isValidRequest(body: unknown): body is ChatRequest {
  const b = body as ChatRequest;
  return (
    typeof b?.npcId === "string" &&
    Array.isArray(b.history) &&
    b.history.length > 0 &&
    b.history.every(
      (m: ChatMessage) =>
        (m?.speaker === "player" || m?.speaker === "npc") &&
        typeof m.text === "string",
    )
  );
}

function validProgress(
  progress: unknown,
): { phaseTitle: string; objective: string } | undefined {
  const p = progress as { phaseTitle?: unknown; objective?: unknown } | undefined;
  if (typeof p?.phaseTitle !== "string" || typeof p.objective !== "string") {
    return undefined;
  }
  return {
    phaseTitle: p.phaseTitle.slice(0, 50),
    objective: p.objective.slice(0, 300),
  };
}

function validToday(today: unknown): string | undefined {
  return typeof today === "string" ? today.slice(0, 10) : undefined;
}

function validMeeting(meeting: unknown): MeetingContext | undefined {
  const m = meeting as Partial<MeetingContext> | undefined;
  const isMinutes = (v: unknown): v is number =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 180;
  if (!isMinutes(m?.totalMinutes) || !isMinutes(m.minutesLeft) || typeof m.byMail !== "boolean") {
    return undefined;
  }
  return { totalMinutes: m.totalMinutes, minutesLeft: m.minutesLeft, byMail: m.byMail };
}

function validJointMeeting(value: unknown): JointMeetingContext | undefined {
  const j = value as Partial<JointMeetingContext> | undefined;
  if ((j?.stage !== "comment" && j?.stage !== "reaction") || typeof j.docSummary !== "string" || typeof j.point !== "string") {
    return undefined;
  }
  return { stage: j.stage, docSummary: j.docSummary.slice(0, 1500), point: j.point.slice(0, 300) };
}

async function handleChat(req: IncomingMessage, res: ServerResponse) {
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return sendJson(res, 400, { error: "invalid JSON" });
  }
  if (!isValidRequest(body)) {
    return sendJson(res, 400, { error: "invalid request" });
  }

  const persona = PERSONAS[body.npcId];
  if (!persona) return sendJson(res, 404, { error: "unknown npc" });

  const history = body.history.slice(-MAX_HISTORY).map((m) => ({
    speaker: m.speaker,
    text: m.text.slice(0, MAX_TEXT_LENGTH),
  }));

  try {
    const { reply, usedFallback } = await generateNpcReply(persona, history, {
      progress: validProgress(body.progress),
      today: validToday(body.today),
      meeting: validMeeting(body.meeting),
      jointMeeting: validJointMeeting(body.jointMeeting),
    });
    sendJson(res, 200, { reply, usedFallback });
  } catch (err) {
    console.error("[chat]", err);
    sendJson(res, 502, { error: "AIからの応答を取得できませんでした" });
  }
}

function isValidExtractRequest(body: unknown): body is ExtractRequest {
  const b = body as ExtractRequest;
  return (
    (b?.npcId === undefined || typeof b.npcId === "string") &&
    typeof b.question === "string" &&
    typeof b.reply === "string"
  );
}

async function handleExtract(req: IncomingMessage, res: ServerResponse) {
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return sendJson(res, 400, { error: "invalid JSON" });
  }
  if (!isValidExtractRequest(body)) {
    return sendJson(res, 400, { error: "invalid request" });
  }
  let speakerName = "新人自身の記録";
  if (body.npcId !== undefined) {
    const persona = PERSONAS[body.npcId];
    if (!persona) return sendJson(res, 404, { error: "unknown npc" });
    speakerName = persona.name;
  }

  try {
    const found = await extractFacts(
      speakerName,
      body.question.slice(0, MAX_TEXT_LENGTH),
      body.reply.slice(0, MAX_TEXT_LENGTH * 2),
    );
    sendJson(res, 200, { found });
  } catch (err) {
    console.error("[extract]", err);
    sendJson(res, 502, { error: "情報の抽出に失敗しました" });
  }
}

createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/chat") {
    void handleChat(req, res);
    return;
  }
  if (req.method === "POST" && req.url === "/api/extract") {
    void handleExtract(req, res);
    return;
  }
  sendJson(res, 404, { error: "not found" });
}).listen(PORT, () => {
  console.log(
    `API server: http://localhost:${PORT}  (LLM: ${process.env.LLM_MODEL ?? "qwen2.5"} @ ${process.env.LLM_BASE_URL ?? "http://localhost:11434/v1"})`,
  );
});
