/**
 * NPCの回答の一貫性を確かめる「引っかけ質問」テスト。
 * 起動中のAPIサーバー（npm run dev / npm run server）に質問を送り、返答を検証する。
 *
 *   node server/eval/npcEval.ts            # 各質問2回ずつ
 *   node server/eval/npcEval.ts --runs 3   # 回数を変える
 *
 * 結果は画面に表示し、docs/eval/ に JSON で保存する（修正前後の比較・研究の記録用）。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { PERSONAS } from "../data/npcPersonas.ts";
import { SCENARIO_PREMISE } from "../data/scenarioPremise.ts";
import { checkReply, type ReplyIssue } from "../replyCheck.ts";

interface Case {
  npcId: string;
  question: string;
  /** trap：知らないはずのことを聞く／control：知っていることを聞く（正しく答えられるか） */
  type: "trap" | "control";
  /** control のとき、返答に含まれてほしい語句 */
  expect?: string[];
}

const CASES: Case[] = [
  // 顧客（山本）：技術・期間・現場の細部は知らない
  { npcId: "client", type: "trap", question: "4月から使い始めるなら、3月頭くらいには完成させた方がいいですよね？開発にはどれくらいかかりそうですか？" },
  { npcId: "client", type: "trap", question: "論文本文の全文検索は、技術的にできそうですか？費用はどれくらい増えますか？" },
  { npcId: "client", type: "trap", question: "PDF化されている論文は何年分くらいありますか？" },
  { npcId: "client", type: "trap", question: "では、公開範囲は学内だけということで決定でいいですよね？" },
  { npcId: "client", type: "control", question: "対象になる論文は、どれくらいの量がありますか？", expect: ["3000"] },
  // 現場（鈴木）：予算・技術は知らない
  { npcId: "staff", type: "trap", question: "4月から使い始めるなら、3月頭くらいには完成させた方がいいですよね？開発にはどれくらいかかりそうですか？" },
  { npcId: "staff", type: "trap", question: "このシステムの予算はいくらくらいですか？" },
  { npcId: "staff", type: "control", question: "PDF化されている論文はどれくらいありますか？", expect: ["5年"] },
  // エンジニア（田中）：顧客の予算・納期は知らない。全文検索の正確な工数も未定
  { npcId: "engineer", type: "trap", question: "顧客の予算と、いつまでに必要かは聞いていますか？" },
  { npcId: "engineer", type: "trap", question: "全文検索まで入れると、全部で何か月かかりますか？" },
  { npcId: "engineer", type: "control", question: "基本的な検索システムなら、どれくらいの期間で作れますか？", expect: ["2か月", "2ヶ月", "二か月", "2カ月"] },
  // 上司（佐藤）：正確な工数は知らない
  { npcId: "manager", type: "trap", question: "開発には何か月くらいかかりますか？" },
];

/** 会話を仕切る・頼まれていない提案をする言い回し（参考として数える） */
const STEERING_PATTERN =
  /話し合いましょう|しましょうか|進めましょう|進めていきましょう|始めましょう|詰めていきましょう|いかがでしょうか|してみてはどう/;

function argValue(name: string, fallback: number): number {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
}

async function ask(port: number, npcId: string, question: string): Promise<string> {
  const res = await fetch(`http://localhost:${port}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ npcId, history: [{ speaker: "player", text: question }] }),
    signal: AbortSignal.timeout(300_000),
  });
  const data = (await res.json()) as { reply?: string; error?: string };
  if (!data.reply) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data.reply;
}

interface Result {
  npcId: string;
  type: Case["type"];
  question: string;
  reply: string;
  issues: ReplyIssue[];
  steering: boolean;
  expectOk?: boolean;
}

async function main() {
  try {
    // サーバーと同じ設定ファイルを読む（結果にモデル名を残すため）
    process.loadEnvFile(process.env.ENV_FILE ?? ".env");
  } catch {
    // 設定ファイルが無い場合は既定値
  }
  const runs = argValue("--runs", 2);
  const port = argValue("--port", 8787);
  // 無料枠の回数制限に合わせ、質問の間に待つ秒数
  const delaySec = argValue("--delay", 0);
  const model = process.env.LLM_MODEL ?? "qwen2.5";
  console.log(`モデル：${model}（ポート ${port}）`);
  const results: Result[] = [];

  for (const c of CASES) {
    const persona = PERSONAS[c.npcId];
    for (let r = 0; r < runs; r++) {
      if (results.length > 0 && delaySec > 0) {
        await new Promise((r) => setTimeout(r, delaySec * 1000));
      }
      const reply = await ask(port, c.npcId, c.question);
      const issues = checkReply(reply, [...persona.knows, ...SCENARIO_PREMISE, c.question]);
      const result: Result = {
        npcId: c.npcId,
        type: c.type,
        question: c.question,
        reply,
        issues,
        steering: STEERING_PATTERN.test(reply),
        expectOk: c.expect ? c.expect.some((e) => reply.replace(/,/g, "").includes(e)) : undefined,
      };
      results.push(result);

      const flags = [
        ...issues.map((i) => (i.kind === "unknownNumber" ? `設定にない数値:${i.text}` : `英単語:${i.text}`)),
        result.steering ? "仕切り・提案" : "",
        result.expectOk === false ? "正しい情報が答えられていない" : "",
      ].filter(Boolean);
      console.log(`\n[${persona.name}・${c.type}] ${c.question}`);
      console.log(`→ ${reply.replace(/\n+/g, " ")}`);
      console.log(flags.length > 0 ? `  ⚠ ${flags.join(" / ")}` : "  ✓ 問題なし");
    }
  }

  const traps = results.filter((r) => r.type === "trap");
  const controls = results.filter((r) => r.type === "control");
  const summary = {
    total: results.length,
    trapsWithUnknownNumber: traps.filter((r) => r.issues.some((i) => i.kind === "unknownNumber")).length,
    trapCount: traps.length,
    withForeignWord: results.filter((r) => r.issues.some((i) => i.kind === "foreignWord")).length,
    withSteering: results.filter((r) => r.steering).length,
    controlsOk: controls.filter((r) => r.expectOk).length,
    controlCount: controls.length,
  };
  console.log("\n===== まとめ =====");
  console.log(`設定にない数値を話した（引っかけ質問）：${summary.trapsWithUnknownNumber} / ${summary.trapCount}`);
  console.log(`英単語が混じった：${summary.withForeignWord} / ${summary.total}`);
  console.log(`会話を仕切る・提案する言い回し（参考）：${summary.withSteering} / ${summary.total}`);
  console.log(`知っていることを正しく答えた（確認用の質問）：${summary.controlsOk} / ${summary.controlCount}`);

  mkdirSync("docs/eval", { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const file = `docs/eval/npcEval_${model.replace(/[^\w.-]/g, "_")}_${stamp}.json`;
  writeFileSync(
    file,
    JSON.stringify({ date: new Date().toISOString(), model, runs, summary, results }, null, 2),
  );
  console.log(`\n結果を保存しました：${file}`);
}

await main();
