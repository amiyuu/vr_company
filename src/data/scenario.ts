/**
 * シナリオの業務フェーズ定義（シナリオデータ）。
 * 進行条件はプログラム（src/game/scenario.ts）が判定する。AIの会話内容には依存しない。
 * 現時点の内容は仮設定。
 */
export interface Phase {
  id: string;
  title: string;
  /** 画面に表示する「次にやること」 */
  objective: string;
  /**
   * 完了条件
   * - introDone：指定NPCの最初の説明（固定セリフ）を聞き終える
   * - report：requiredItems をすべて記録し、上司に報告する
   * - decision：判断（src/data/decisions.ts の id）を決めて、上司に伝える
   */
  completion:
    | { type: "introDone"; npcId: string }
    | { type: "report" }
    | { type: "decision"; decisionIds: string[] };
  /** まだ決めていない判断ごとの「次にやること」（判断の id → 文面）。なければ objective を使う */
  decisionObjectives?: Record<string, string>;
  /** 結末が出たあとの「次にやること」（最後のフェーズ） */
  objectiveAfterEnding?: string;
  /** このフェーズに入ったときに起きるトラブル（行動ログに残す） */
  troubleOnStart?: string;
  /** このフェーズで集めるべき情報項目（src/data/infoItems.ts の id） */
  requiredItems: string[];
  /** 報告して完了したときの上司のひとこと（次のフェーズへの指示） */
  completionMessage?: string;
}

export const PHASES: Phase[] = [
  {
    id: "orientation",
    title: "入社・業務説明",
    objective: "執務スペースの奥にいる佐藤部長に話しかけて、業務の説明を受けましょう。",
    completion: { type: "introDone", npcId: "manager" },
    requiredItems: [],
  },
  {
    id: "clientHearing",
    title: "顧客ヒアリング",
    objective:
      "会議室にいる顧客の山本さんに、依頼の内容を詳しく聞きましょう。大事な情報は業務ノートに記録し、聞き終えたら佐藤部長に報告します。",
    completion: { type: "report" },
    requiredItems: ["users", "targetData", "problem", "budget", "deadline", "publicScope"],
    completionMessage:
      "顧客の要望がだいぶ見えてきましたね。ただ、実際に論文を管理しているのは図書館です。次は現場の鈴木さんに、今の業務の様子を聞いてみてください。",
  },
  {
    id: "fieldHearing",
    title: "現場ヒアリング",
    objective:
      "エントランスにいる図書館職員の鈴木さんに、今の業務の実態や困りごとを聞きましょう。記録したら佐藤部長に報告します。",
    completion: { type: "report" },
    // 「非公開の論文」はあえて必須にしない。聞いて記録できたかで、フェーズ5の展開（① 食い違い）が分かれる
    requiredItems: ["currentManagement", "operation"],
    completionMessage:
      "現場の事情もよく分かりました。顧客の希望と現場の実態、両方が見えてきましたね。次は開発側との調整です。エンジニアの田中さんに、実現方法や期間を確認してください。",
  },
  {
    id: "devCoordination",
    title: "開発側との調整",
    objective:
      "デスクにいるエンジニアの田中さんに、実現方法や開発にかかる期間を確認しましょう。記録したら佐藤部長に報告します。",
    completion: { type: "report" },
    requiredItems: ["devPeriod", "fullTextCost"],
    completionMessage:
      "これで顧客・現場・開発、それぞれの立場から必要な情報が集まりましたね。お疲れさまでした。ただ、ここで問題があります。田中さんの概算を全部足すと、予算の300万円も、4月1日の運用開始も超えてしまいます。全部は入りません。何を入れて何を後回しにするか、あなたの案を決めて、理由と一緒に私に伝えてください。",
  },
  {
    id: "adjustment",
    title: "調整・判断",
    objective:
      "予算と期間が足りません。田中さんの概算をもとに、何を入れて何を後回しにするかを決め、理由を添えて佐藤部長に伝えましょう（佐藤部長との会話の「🧭 判断1を決める」から）。",
    completion: { type: "decision", decisionIds: ["scope", "publicScope"] },
    decisionObjectives: {
      publicScope:
        "公開範囲を決めます。山本さんの希望と、鈴木さんから聞いた非公開の論文のことをふまえて、どうするか決め、理由を添えて佐藤部長に伝えましょう（「🧭 判断2を決める」から）。",
    },
    requiredItems: [],
    troubleOnStart: "schedule",
    completionMessage:
      "判断はこれでそろいました。決めた内容をもとに、要件定義書をまとめて私に提出してください。要件一覧とスケジュールの表は、判断の内容から下書きを用意しておきます。",
  },
  {
    id: "policy",
    title: "要件定義書の作成",
    objective:
      "判断した内容をもとに要件定義書（目的・利用者・要件一覧・スケジュール・リスク）をまとめて、佐藤部長に提出しましょう（佐藤部長との会話の「📄 要件定義書を作る」から）。",
    objectiveAfterEnding:
      "結果が出ました。佐藤部長に報告・相談すると、結果をもう一度見られます。業務ノートの「📥 行動ログを保存」で記録を保存しておきましょう。",
    completion: { type: "report" },
    requiredItems: [],
  },
];
