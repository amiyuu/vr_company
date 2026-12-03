/**
 * ヒアリングで集めるべき情報項目（シナリオデータ）。
 * 重要情報の判定・業務ノートの項目一覧・部長への相談時の助言に使う。
 * 項目の内容（答え）はここには書かない。答えはサーバー側のNPC設定にのみある。
 * 現時点の項目は仮設定。
 */
export interface InfoItem {
  id: string;
  label: string;
  /** 判定AIに渡す、この項目が何を指すかの説明 */
  description: string;
  /** この情報を知っているNPC（部長の助言で「誰に聞くか」を示すのに使う） */
  sources: string[];
  /** 部長の助言で使う、観点を示す問いかけ */
  question: string;
}

export const INFO_ITEMS: InfoItem[] = [
  {
    id: "users",
    label: "想定利用者",
    description: "システムを使う人は誰か",
    sources: ["client"],
    question: "誰がこのシステムを使うのか",
  },
  {
    id: "targetData",
    label: "対象データ",
    description: "検索対象となる論文の種類・件数・年数",
    sources: ["client"],
    question: "どんな論文を、どれくらいの量扱うのか",
  },
  {
    id: "problem",
    label: "現状の困りごと",
    description: "今、論文を探す・管理するうえで困っていること",
    sources: ["client", "staff"],
    question: "今、何に困っているのか",
  },
  {
    id: "budget",
    label: "予算",
    description: "プロジェクトの予算の金額",
    sources: ["client", "manager"],
    question: "予算はどのくらいか",
  },
  {
    id: "deadline",
    label: "希望納期",
    description: "いつから使い始めたいか、いつまでに必要か",
    sources: ["client", "manager"],
    question: "いつから使い始めたいのか",
  },
  {
    id: "publicScope",
    label: "公開範囲",
    description: "学外公開するかなど、誰に公開するかの方針や迷い",
    sources: ["client"],
    question: "誰に公開するのか（学内だけか、学外もか）",
  },
  {
    id: "currentManagement",
    label: "現在の管理方法",
    description: "目録の内容、PDF化の状況など今のデータ管理の実態",
    sources: ["staff"],
    question: "今はどうやって論文を管理しているのか",
  },
  {
    id: "operation",
    label: "運用体制",
    description: "論文を管理・登録する担当者の人数や作業負担",
    sources: ["staff"],
    question: "システムを入れた後、誰が登録や更新を担当するのか",
  },
  {
    id: "confidential",
    label: "非公開の論文",
    description: "公開できない論文の存在や扱い",
    sources: ["staff"],
    question: "公開してはいけない論文はないか",
  },
  {
    id: "devPeriod",
    label: "開発期間の目安",
    description: "機能ごとの開発にかかる期間の見込み",
    sources: ["engineer"],
    question: "作るのにどれくらいの期間がかかるのか",
  },
  {
    id: "fullTextCost",
    label: "全文検索の課題",
    description:
      "論文の本文まで検索できるようにする（本文検索・全文検索を追加する）場合の、追加の費用・期間・対象範囲などの条件",
    sources: ["engineer"],
    question: "論文の本文まで検索できるようにするには何が必要か",
  },
];
