export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * OpenAI互換のチャットAPIを呼び出す。
 * Ollama・Gemini・Groq・OpenAI など、LLM_BASE_URL の切り替えで利用できる。
 */
export interface ChatOptions {
  /** JSON形式での出力を要求する */
  json?: boolean;
  temperature?: number;
}

export async function chatCompletion(
  messages: LlmMessage[],
  options: ChatOptions = {},
): Promise<string> {
  const baseUrl = process.env.LLM_BASE_URL ?? "http://localhost:11434/v1";
  const model = process.env.LLM_MODEL ?? "qwen2.5";
  const apiKey = process.env.LLM_API_KEY;

  // 無料枠などで回数制限（429）にかかったら、少し待ってやり直す
  // 混雑（503など、相手側の一時的なエラー）は、短く待って2回までやり直す
  let busyRetries = 0;
  for (let attempt = 0; ; attempt++) {
    const res = await requestCompletion(baseUrl, model, apiKey, messages, options);
    if (res.status === 429 && attempt < 3) {
      const waitSec = Number(res.headers.get("retry-after")) || 20;
      console.log(`[llm] 回数制限のため ${waitSec} 秒待ってやり直します`);
      await new Promise((r) => setTimeout(r, waitSec * 1000));
      continue;
    }
    if ([500, 502, 503, 504].includes(res.status) && busyRetries < 2) {
      const waitSec = busyRetries === 0 ? 2 : 5;
      busyRetries++;
      console.log(`[llm] AIが混雑しているため（${res.status}）${waitSec} 秒待ってやり直します`);
      await res.body?.cancel();
      await new Promise((r) => setTimeout(r, waitSec * 1000));
      continue;
    }
    return readCompletion(res);
  }
}

function requestCompletion(
  baseUrl: string,
  model: string,
  apiKey: string | undefined,
  messages: LlmMessage[],
  options: ChatOptions,
): Promise<Response> {
  return fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: options.temperature ?? 0.7,
      ...(options.json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(120_000),
  });
}

async function readCompletion(res: Response): Promise<string> {
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LLM API error ${res.status}: ${body.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error("LLM API returned an empty response");
  return content;
}
