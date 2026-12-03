import type { ChatMessage } from "../src/api/chatTypes.ts";
import type { NpcPersona } from "./data/npcPersonas.ts";
import { scenarioPremise } from "./data/scenarioPremise.ts";
import { chatCompletion, type LlmMessage } from "./llm.ts";
import { buildSystemPrompt, meetingClosingLine, type ReplyContext } from "./prompt.ts";
import { checkReply, describeIssues, type ReplyIssue } from "./replyCheck.ts";

/**
 * 1回の返答で答える量の制限（③ 時間の制約：1回に質問を詰め込んでも得にならないようにする）。
 * 新人の最新の発言のあとに付けてAIに渡す（画面や行動ログには出ない）。
 */
const ANSWER_LIMIT_NOTE =
  "\n\n（システムからの注意：新人の発言ではありません。この発言の中に聞きたいことが3つ以上あれば、最初の2点にだけ答え、3点目以降の中身には一切触れないこと。「決まっていない」「分からない」とも言わない。聞きたいことが1つか2つなら、普通に答える。）";

/** 検証に通らなかったときに作り直す回数 */
const MAX_RETRIES = 2;

export interface NpcReplyResult {
  reply: string;
  /** 作り直した回数 */
  retries: number;
  /** 作り直しても直らず、安全な定型の返答に差し替えたか */
  usedFallback: boolean;
  /** 検証で見つかった問題（作り直す前のものも含む） */
  issues: ReplyIssue[];
}

/**
 * NPCの返答をAIで作り、プログラムで検証する。
 * 設定にない数値や英単語が混じっていたら作り直し、それでも直らなければ定型の返答にする。
 */
export async function generateNpcReply(
  persona: NpcPersona,
  history: ChatMessage[],
  context: ReplyContext = {},
): Promise<NpcReplyResult> {
  const { progress, today } = context;
  const messages: LlmMessage[] = [
    { role: "system", content: buildSystemPrompt(persona, context) },
    ...history.map(
      (m, i): LlmMessage => ({
        role: m.speaker === "player" ? "user" : "assistant",
        // 最新の発言にだけ、答える量の注意を添える（設定文の最初のほうのルールより守られやすい）
        content: i === history.length - 1 && m.speaker === "player" ? m.text + ANSWER_LIMIT_NOTE : m.text,
      }),
    ),
  ];

  // 話してよい数値・語句の出どころ：自分の設定、共通の前提、新人が言ったこと
  const allowedSources = [
    persona.role,
    ...persona.knows,
    ...scenarioPremise(today),
    ...(progress ? [progress.phaseTitle, progress.objective] : []),
    ...history.filter((m) => m.speaker === "player").map((m) => m.text),
  ];

  const allIssues: ReplyIssue[] = [];
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const raw = await chatCompletion(messages, {
      // 作り直すときは、ぶれを小さくする
      temperature: attempt === 0 ? 0.7 : 0.3,
    });
    // 返答は1つの段落にする（AIが文ごとに改行することがあるため）
    const reply = raw.replace(/\s*\n+\s*/g, "");
    const issues = checkReply(reply, allowedSources);
    if (issues.length === 0) {
      return {
        reply: reply + meetingClosingLine(context.meeting),
        retries: attempt,
        usedFallback: false,
        issues: allIssues,
      };
    }
    allIssues.push(...issues);
    console.log(
      `[chat] ${persona.name}：返答を作り直します（${issues.map((i) => i.text).join("・")}）`,
    );
    messages.push(
      { role: "assistant", content: reply },
      {
        // 途中の system メッセージに対応しないAPI（Gemini など）もあるため、user として伝える
        role: "user",
        content: `（システムからの指示：新人の発言ではありません）${describeIssues(issues)}\n直前の新人の発言に対して、ルールを守った返答をもう一度作ってください。返答の文だけを出力してください。`,
      },
    );
  }

  console.log(`[chat] ${persona.name}：定型の返答に差し替えました`);
  return {
    reply: persona.unsureReply + meetingClosingLine(context.meeting),
    retries: MAX_RETRIES,
    usedFallback: true,
    issues: allIssues,
  };
}
