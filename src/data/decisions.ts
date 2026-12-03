/**
 * 判断の定義（シナリオデータ）。選択肢で分岐を固定し、理由は自由記述で残す。
 * 選択肢ごとの費用・日数は、田中さん（エンジニア）の概算の目安と合わせる（server/data/npcPersonas.ts）。
 * 選ばなかった選択肢の結果も計算できるようにしておく（反実仮想の振り返りで使う）。
 * 数値は仮設定。
 */

/** 1か月・2週間を日数にするときの値（概算なので単純化する） */
const MONTH = 30;
const TWO_WEEKS = 14;

export interface DecisionOption {
  id: string;
  label: string;
  /** 費用の増加（万円） */
  cost: number;
  /** 開発期間の増加（日） */
  days: number;
  /** 運用開始日を遅らせる日数 */
  launchDelayDays?: number;
  /** 画面に見せない状態への影響（信頼・協力度の増減） */
  hidden?: { clientTrust?: number; staffCooperation?: number };
  /** 今すぐ使う日数（確認・調整にかかる日程。画面の「今日」が進む） */
  calendarDays?: number;
}

export interface DecisionQuestion {
  id: string;
  label: string;
  /** 上司に伝えるときなどに使う短い名前 */
  short: string;
  options: DecisionOption[];
}

export interface DecisionDefinition {
  id: string;
  title: string;
  /** 会話のボタンの文言 */
  buttonLabel: string;
  /** 判断1の案に費用・日数を足す判断か（false なら、この判断で見込みを決める） */
  additive: boolean;
  /** 部長の返答の最初の一言（{choice} は選んだ選択肢） */
  ack: string;
  /** この判断が出る条件（分岐）。満たさない場合は判断しない */
  requiresBranch?: { id: string; value: string };
  /** 画面の上に出す説明 */
  lead: string;
  /** どの選択でも必ずかかる分（基本の検索・テスト） */
  fixed: { label: string; cost: number; days: number }[];
  questions: DecisionQuestion[];
  /** 理由の最低文字数 */
  minReasonLength: number;
  /** 対応する評価項目（資料 11.2） */
  skills: string[];
}

export const SCOPE_DECISION: DecisionDefinition = {
  id: "scope",
  title: "判断1：何を入れて、何を後回しにするか",
  buttonLabel: "🧭 判断1を決める",
  additive: false,
  ack: "分かりました。理由も記録しておきますね。",
  lead: "全部入れると、予算300万円も4月1日の運用開始も超えてしまいます。何を入れて何を後回しにするか、あなたの案を決めてください。",
  fixed: [
    { label: "基本の検索（タイトル・著者・年度・キーワード）", cost: 200, days: 2 * MONTH },
    { label: "テストと受け入れ確認", cost: 0, days: TWO_WEEKS },
  ],
  questions: [
    {
      id: "paper",
      short: "紙の電子化",
      label: "紙だけの論文（約2,000件）の電子化",
      options: [
        { id: "none", label: "今回はしない", cost: 0, days: 0 },
        { id: "half", label: "一部（新しい順に約1,000件）", cost: 50, days: TWO_WEEKS },
        { id: "all", label: "全部（約2,000件）", cost: 100, days: MONTH },
      ],
    },
    {
      id: "fullText",
      short: "本文検索",
      label: "直近5年分のPDFの本文検索",
      options: [
        { id: "later", label: "後回しにする", cost: 0, days: 0 },
        { id: "include", label: "入れる", cost: 20, days: TWO_WEEKS },
      ],
    },
    {
      id: "login",
      short: "ログイン連携",
      label: "学内アカウントでのログイン連携",
      options: [
        { id: "later", label: "後回しにする", cost: 0, days: 0 },
        { id: "include", label: "入れる", cost: 50, days: MONTH },
      ],
    },
    {
      id: "launch",
      short: "運用開始日",
      label: "運用開始日",
      options: [
        { id: "keep", label: "4月1日のまま", cost: 0, days: 0 },
        {
          id: "delay",
          label: "1か月遅らせてもらうよう相談する",
          cost: 0,
          days: 0,
          launchDelayDays: MONTH,
          // 山本さんは「早く使い始めること」を重視している
          hidden: { clientTrust: -10 },
        },
      ],
    },
  ],
  minReasonLength: 10,
  skills: ["意思決定", "調整"],
};

/**
 * 判断2（① 食い違い）：現場の「非公開の論文」を聞いて記録できていた場合だけ出る。
 * 記録できていなければ、この判断はなく、手戻りになる（src/data/troubles.ts）。
 */
export const PUBLIC_SCOPE_DECISION: DecisionDefinition = {
  id: "publicScope",
  title: "判断2：公開範囲をどう決めるか",
  buttonLabel: "🧭 判断2を決める",
  additive: true,
  ack: "分かりました。公開範囲は「{choice}」で進めましょう。理由も記録しておきますね。",
  requiresBranch: { id: "confidential", value: "prepared" },
  lead: "山本さんは、将来的には卒業生（学外）にも使ってほしいと考えています。一方、鈴木さんによると、企業との共同研究による論文など、非公開指定の論文があります。公開範囲をどうするか決めてください。",
  fixed: [],
  questions: [
    {
      id: "scope",
      short: "公開範囲",
      label: "公開範囲",
      options: [
        {
          id: "internal",
          label: "まずは学内限定で公開する",
          cost: 0,
          days: 0,
          // 現場は安心できるが、学外にも使ってほしい山本さんの希望は先送りになる
          hidden: { clientTrust: -5, staffCooperation: 5 },
        },
        {
          id: "external",
          label: "学外にも公開し、非公開の論文を除く仕組みを入れる",
          cost: 30,
          days: TWO_WEEKS,
          // 山本さんの希望に沿うが、非公開の指定を管理する現場の作業が増える
          hidden: { clientTrust: 5, staffCooperation: -5 },
        },
        {
          id: "confirm",
          label: "山本さんと鈴木さんの両方に確認してから決める",
          cost: 0,
          days: 0,
          calendarDays: 5,
          hidden: { clientTrust: 5, staffCooperation: 10 },
        },
      ],
    },
  ],
  minReasonLength: 10,
  skills: ["課題発見", "調整", "リスク管理"],
};

export const DECISIONS: DecisionDefinition[] = [SCOPE_DECISION, PUBLIC_SCOPE_DECISION];

/** 質問ごとに選んだ選択肢（質問の id → 選択肢の id） */
export type DecisionChoices = Record<string, string>;

export interface DecisionEstimate {
  /** 費用の見込み（万円） */
  cost: number;
  /** 開発にかかる見込みの日数 */
  days: number;
  /** 運用開始日を遅らせる日数 */
  launchDelayDays: number;
  /** 今すぐ使う日数 */
  calendarDays: number;
  /** 画面に見せない状態への影響の合計 */
  hidden: { clientTrust: number; staffCooperation: number };
}

/** 選んだ内容から、費用・日数の見込みを計算する（全部選ばれていなければ null） */
export function estimateDecision(
  def: DecisionDefinition,
  choices: DecisionChoices,
): DecisionEstimate | null {
  const result: DecisionEstimate = {
    cost: def.fixed.reduce((s, f) => s + f.cost, 0),
    days: def.fixed.reduce((s, f) => s + f.days, 0),
    launchDelayDays: 0,
    calendarDays: 0,
    hidden: { clientTrust: 0, staffCooperation: 0 },
  };
  for (const q of def.questions) {
    const option = q.options.find((o) => o.id === choices[q.id]);
    if (!option) return null;
    result.cost += option.cost;
    result.days += option.days;
    result.launchDelayDays += option.launchDelayDays ?? 0;
    result.calendarDays += option.calendarDays ?? 0;
    result.hidden.clientTrust += option.hidden?.clientTrust ?? 0;
    result.hidden.staffCooperation += option.hidden?.staffCooperation ?? 0;
  }
  return result;
}

/** 選んだ内容を、ログやきっかけ（cause）用の短い文字列にする（例："paper=all,fullText=later,…"） */
export function choicesKey(def: DecisionDefinition, choices: DecisionChoices): string {
  return def.questions.map((q) => `${q.id}=${choices[q.id]}`).join(",");
}

/** すべての選び方を列挙する（反実仮想：選ばなかった道の結果を出すため） */
export function allChoiceCombinations(def: DecisionDefinition): DecisionChoices[] {
  let combos: DecisionChoices[] = [{}];
  for (const q of def.questions) {
    combos = combos.flatMap((c) => q.options.map((o) => ({ ...c, [q.id]: o.id })));
  }
  return combos;
}

/** 選んだ内容を「紙の電子化：全部（約2,000件）／本文検索：入れる…」の形にする */
export function describeChoices(def: DecisionDefinition, choices: DecisionChoices): string {
  return def.questions
    .map((q) => `${q.short}：${q.options.find((o) => o.id === choices[q.id])?.label ?? "未選択"}`)
    .join("／");
}
