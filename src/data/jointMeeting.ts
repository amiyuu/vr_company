/**
 * 合同会議（シナリオデータ）。要件定義書を提出したあと、会議室で関係者に説明する。
 * - 誰がどの順に話すか、何を指摘するかはプログラムが決める（AIは指摘を自分の言葉にして、回答を受け止めるだけ）
 * - 指摘は、プロジェクトの状態と要件定義書の中身から選ぶ。各人の指摘のうち、条件に合う最初の1つを使う
 * - 会議の内容は結末を変えない（結末は判断と分岐だけで決まる。反実仮想の計算を保つため）
 * 文面は仮設定。
 */

export const JOINT_MEETING_BUTTON = "🗣 合同会議を始める";

/** 指摘を選ぶための材料（プログラムが状態と要件定義書から作る） */
export interface MeetingFacts {
  /** 運用開始に足りない日数（間に合うなら 0） */
  lateDays: number;
  /** 予算を超えた金額（万円。収まっていれば 0） */
  overBudget: number;
  /** 運用開始日を遅らせたか */
  launchDelayed: boolean;
  /** 運用開始日（例：「4月1日」） */
  launchLabel: string;
  /** スケジュールで全部終わる日（例：「3月20日」） */
  endLabel: string;
  /** 判断1の選択（質問 id → 選択肢 id） */
  scope: Record<string, string>;
  /** 非公開の論文を事前に聞いていたか（rework＝後から指摘されて手戻り） */
  confidential: "prepared" | "rework" | null;
  /** 判断2の選択（手戻りのときは null） */
  publicScope: string | null;
  /** 優先度を「高」にしたのに、今回は入れない要件 */
  highButLater: { label: string; status: string } | null;
  /** 優先度を「低」にしたのに、今回入れる要件（費用・期間がかかるもの） */
  lowButIncluded: { label: string; status: string } | null;
}

export interface MeetingPoint {
  id: string;
  when: (f: MeetingFacts) => boolean;
  /** 指摘の中身（このまま話しても通じる文。AIが言い換えに失敗したときもこれを使う） */
  text: (f: MeetingFacts) => string;
}

export interface MeetingSpeaker {
  npcId: string;
  /** 部長が指名するときの一言 */
  call: string;
  points: MeetingPoint[];
}

export const MEETING_SPEAKERS: MeetingSpeaker[] = [
  {
    npcId: "client",
    call: "まず山本さん、お願いします。",
    points: [
      {
        id: "late",
        when: (f) => f.lateDays > 0,
        text: (f) =>
          `このスケジュールだと、${f.launchLabel}の運用開始に間に合わないように見えます。新年度から使い始めたいので、そこをどう考えているか教えてください。`,
      },
      {
        id: "overBudget",
        when: (f) => f.overBudget > 0,
        text: (f) =>
          `費用が予算の300万円を${f.overBudget}万円超えていますね。この金額だと、大学の中で通すのは難しいです。`,
      },
      {
        id: "launchDelayed",
        when: (f) => f.launchDelayed,
        text: (f) =>
          `運用開始を${f.launchLabel}に遅らせる案なんですね。新年度から使いたかったので、正直なところ残念です。遅らせる理由を、学内にも説明できるようにしたいです。`,
      },
      {
        id: "internalOnly",
        when: (f) => f.publicScope === "internal",
        text: () =>
          "まずは学内限定で公開するんですね。卒業生にも使ってほしかったので、学外への公開をこの先どう考えているか知りたいです。",
      },
      {
        id: "paperNone",
        when: (f) => f.scope.paper === "none",
        text: () =>
          "紙だけの論文は、今回は探せないままなんですね。古い論文を探したいという声もあるので、学内にどう説明すればいいか教えてください。",
      },
      {
        id: "default",
        when: () => true,
        text: () =>
          "キーワードで探せるようになれば、問い合わせも減りそうで助かります。今回入れなかった機能は、この先どう考えればいいですか。",
      },
    ],
  },
  {
    npcId: "staff",
    call: "次に鈴木さん、図書館の立場からお願いします。",
    points: [
      {
        id: "rework",
        when: (f) => f.confidential === "rework",
        text: () =>
          "最初の案では、非公開指定の論文のことが抜けていましたよね。今の案で、非公開の論文が見えてしまわない形になっているか、確認させてください。",
      },
      {
        id: "externalWork",
        when: (f) => f.publicScope === "external",
        text: () =>
          "学外にも公開して、非公開の論文を除く仕組みを入れるんですね。どの論文が非公開かの指定は図書館で管理することになるので、職員2名で回せるかが心配です。",
      },
      {
        id: "paperWork",
        when: (f) => f.scope.paper === "all" || f.scope.paper === "half",
        text: () =>
          "紙の論文を電子化するなら、冊子を探して外注に出す準備は図書館でやることになりますよね。職員2名で兼務しているので、作業の段取りが気になります。",
      },
      {
        id: "confirmThanks",
        when: (f) => f.publicScope === "confirm",
        text: () =>
          "公開範囲を決める前に、私と山本さんの両方に確認してもらえるのは助かります。確認のときに、非公開指定の論文をどう扱うかを一緒に決めたいです。",
      },
      {
        id: "default",
        when: () => true,
        text: () =>
          "学内限定なら、非公開の論文の扱いも安心です。あとは、登録や管理の作業が今より増えないかだけが気になっています。",
      },
    ],
  },
  {
    npcId: "engineer",
    call: "最後に田中さん、開発の立場からお願いします。",
    points: [
      {
        id: "highButLater",
        when: (f) => f.highButLater !== null,
        text: (f) =>
          `要件一覧で「${f.highButLater!.label}」の優先度を高にしていますが、今回の扱いは「${f.highButLater!.status}」になっていますね。優先度が高いのに今回入れない理由を、説明してもらえますか。`,
      },
      {
        id: "lowButIncluded",
        when: (f) => f.lowButIncluded !== null,
        text: (f) =>
          `要件一覧で「${f.lowButIncluded!.label}」は優先度を低にしているのに、今回は「${f.lowButIncluded!.status}」になっていますね。費用と期間をかけて入れる理由はありますか。`,
      },
      {
        id: "late",
        when: (f) => f.lateDays > 0,
        text: (f) =>
          `作業を順番に並べると、終わるのは${f.endLabel}ごろで、${f.launchLabel}の運用開始に${f.lateDays}日足りません。どこを削るか、どう進めるか、考えはありますか。`,
      },
      {
        id: "default",
        when: () => true,
        text: (f) =>
          `このスケジュールなら、${f.endLabel}ごろに終わる見込みで、${f.launchLabel}の運用開始に間に合いますね。ただ、足した見積もりなので、どこかが遅れたときにどうするかは決めておきたいです。`,
      },
    ],
  },
];

/** 部長（司会）の決まった言葉。AIは使わない */
export const MEETING_MANAGER_LINES = {
  /** 要件定義書を受け取ったとき（会議室へ案内する） */
  received:
    "受け取りました。では、会議室で山本さん・鈴木さん・田中さんに、この要件定義書を説明しましょう。それぞれの立場から気になる点を出してもらうので、あなたが答えてください。",
  /** 会議の始まり */
  opening: "それでは、要件定義書の内容について、皆さんから気になる点を出してもらいます。",
  /** 会議の終わり（このあとに結末のひとことが続く） */
  closing: "皆さん、ありがとうございました。",
  /** 会議をまだ終えていないときに報告した場合 */
  reminder: `会議室で、関係者に要件定義書を説明しましょう。「${JOINT_MEETING_BUTTON}」から始められます。`,
};

/** 回答の最低文字数（6c と同じチェックを使う） */
export const MEETING_ANSWER_MIN_LENGTH = 10;
