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

/**
 * 合同会議で、新人の回答を受け止めるときの注意（6e）。最新の発言のあとに付ける（画面や行動ログには出ない）。
 * 設定文の中に書くだけだと、答えになっていない回答でも好意的に受け止めたり、話を広げたりしやすいため。
 */
const MEETING_REACTION_NOTE =
  "\n\n（システムからの注意：新人の発言ではありません。これは、あなたがさっき会議で出した指摘への、新人の回答です。2文以内で受け止めてください。回答が指摘に具体的に答えていない場合（決意やあいさつだけ、指摘と関係のない話、「特にない」など）は、好意的に受け止めず、答えになっていないことを率直に伝えて、何を聞きたかったのかを短く言い直してください。具体的に答えている場合は、納得できる点を認め、気になる点があれば一言だけ添えてください。指摘と関係のない新しい話題・人物・提案は出さないでください。）";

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

/** 最新の発言に添える注意（合同会議の指摘では、言うことをプログラムが決めているので付けない） */
function lastNote(context: ReplyContext): string {
  if (!context.jointMeeting) return ANSWER_LIMIT_NOTE;
  return context.jointMeeting.stage === "reaction" ? MEETING_REACTION_NOTE : "";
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
        content: i === history.length - 1 && m.speaker === "player" ? m.text + lastNote(context) : m.text,
      }),
    ),
  ];

  // 話してよい数値・語句の出どころ：自分の設定、共通の前提、新人が言ったこと
  const allowedSources = [
    persona.role,
    ...persona.knows,
    ...scenarioPremise(today),
    ...(progress ? [progress.phaseTitle, progress.objective] : []),
    ...(context.jointMeeting ? [context.jointMeeting.docSummary, context.jointMeeting.point] : []),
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
  // 合同会議では「分かりません」は不自然なので、指摘はプログラムの文をそのまま、受け止めは短い決まり文句にする
  const fallback = context.jointMeeting
    ? context.jointMeeting.stage === "comment"
      ? context.jointMeeting.point
      : "分かりました。ありがとうございます。"
    : persona.unsureReply + meetingClosingLine(context.meeting);
  return {
    reply: fallback,
    retries: MAX_RETRIES,
    usedFallback: true,
    issues: allIssues,
  };
}
