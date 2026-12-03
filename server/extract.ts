import { INFO_ITEMS } from "../src/data/infoItems.ts";
import type { ExtractedFact } from "../src/api/chatTypes.ts";
import { chatCompletion } from "./llm.ts";

const MAX_VALUE_LENGTH = 80;

function buildExtractionPrompt(): string {
  const items = INFO_ITEMS.map((item) => `- ${item.id}：${item.label}（${item.description}）`)
    .join("\n");

  return `あなたは、システム開発のヒアリング内容を記録する担当者です。
新人プロジェクトデザイナーの質問と、相手の返答を読み、以下の情報項目に当てはまる事実を抽出してください。

# 情報項目（id：名前（説明））
${items}

# ルール
- 「相手の返答」の中で明確に述べられた事実だけを抽出する。推測・一般論・新人の質問の内容は含めない。
- 「分からない」「〜に聞いてほしい」など、情報が得られていない場合は抽出しない。
- value は日本語で、具体的な数値や固有の事実を残して40文字程度に要約する。
- 当てはまるものがなければ found を空配列にする。
- 次のJSON形式だけを出力する：{"found":[{"id":"項目のid","value":"要約"}]}`;
}

function parseJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * 1回分のやり取り（質問と返答）から情報項目を抽出する。
 * 結果はプレーヤーへのヒント表示と、後の評価に使う（自動でノートに記録はしない）。
 */
export async function extractFacts(
  speakerName: string,
  question: string,
  reply: string,
): Promise<ExtractedFact[]> {
  const validIds = INFO_ITEMS.map((item) => item.id);

  const output = await chatCompletion(
    [
      { role: "system", content: buildExtractionPrompt() },
      {
        role: "user",
        content: `# 新人の質問\n${question}\n\n# 相手（${speakerName}）の返答\n${reply}`,
      },
    ],
    { json: true, temperature: 0 },
  );

  const parsed = parseJsonObject(output) as {
    found?: { id?: unknown; value?: unknown }[];
  } | null;
  if (!parsed || !Array.isArray(parsed.found)) return [];

  const facts: ExtractedFact[] = [];
  for (const f of parsed.found) {
    if (typeof f?.id !== "string" || typeof f.value !== "string") continue;
    if (!validIds.includes(f.id)) continue;
    if (facts.some((existing) => existing.itemId === f.id)) continue;
    const value = f.value.trim().slice(0, MAX_VALUE_LENGTH);
    if (value) facts.push({ itemId: f.id, value });
  }
  return facts;
}
