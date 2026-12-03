/**
 * NPC定義（シナリオデータ）。
 * 現時点の人物・セリフは動作確認用の仮設定であり、確定仕様ではない。
 * Step 3 以降で性格・知識範囲などを追加し、AI会話に利用する想定。
 */
export interface NpcDefinition {
  id: string;
  name: string;
  /** 他の人物が呼ぶときの呼び方（例：山本さん） */
  callName: string;
  role: string;
  /** 進捗の報告・相談を受け付けるか（上司） */
  acceptsConsult?: boolean;
  position: { x: number; z: number };
  /** 初期の向き（ラジアン、0で+Z方向） */
  facing: number;
  color: number;
  lines: string[];
}

export const NPCS: NpcDefinition[] = [
  {
    id: "manager",
    name: "佐藤 部長",
    callName: "佐藤部長",
    role: "上司／PM",
    acceptsConsult: true,
    position: { x: -2, z: -4.5 },
    facing: 0,
    color: 0x34495e,
    lines: [
      "ようこそ、VR COMPANYへ。今日からプロジェクトデザイナーとして働いてもらいます。",
      "早速ですが、大学から『卒業生の論文を簡単に探せるシステム』の依頼が来ています。",
      "まずは会議室にいる顧客の山本さんに話を聞いてみてください。予算と納期も意識してくださいね。",
      "聞いた内容は業務ノートに記録すること。何を聞けばいいか迷ったら、いつでも私に進捗を報告・相談してください。",
    ],
  },
  {
    id: "client",
    name: "山本 様",
    callName: "山本さん",
    role: "顧客（大学 研究支援課）",
    position: { x: 6.5, z: -1.5 },
    facing: 0,
    color: 0x8e44ad,
    lines: [
      "はじめまして。今日はよろしくお願いします。",
      "卒業生の論文がたくさんあるのですが、探すのがとにかく大変で……。",
      "もっと簡単に論文を探せるようにしてほしいんです。具体的に何が必要かは、正直まだよく分かっていなくて。",
    ],
  },
  {
    id: "staff",
    name: "鈴木さん",
    callName: "鈴木さん",
    role: "現場担当者（図書館 職員）",
    position: { x: 7, z: 4 },
    facing: -Math.PI / 2,
    color: 0x27ae60,
    lines: [
      "図書館で論文の管理をしている鈴木です。",
      "今は紙の目録とExcelで管理していて、問い合わせが来るたびに手作業で探しています。",
      "新しいシステムを入れるなら、登録や更新の手間が増えないようにしてほしいですね。",
    ],
  },
  {
    id: "engineer",
    name: "田中さん",
    callName: "田中さん",
    role: "エンジニア",
    position: { x: -5.75, z: 1.0 },
    facing: 0,
    color: 0xd35400,
    lines: [
      "エンジニアの田中です。技術面で分からないことがあれば聞いてください。",
      "検索システム自体は作れますが、どこまでの機能を入れるかで工数が大きく変わります。",
      "要件が固まったら、実現できるかどうか一緒に確認しましょう。",
    ],
  },
];
