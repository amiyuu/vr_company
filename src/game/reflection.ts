import { PUBLIC_SCOPE_DECISION, SCOPE_DECISION, type DecisionChoices } from "../data/decisions";
import { ENDINGS, describeProblem, type EndingId, type Problem } from "../data/endings";
import { launchDateLabel, type ProjectState } from "../data/projectState";
import { judgeEnding, simulatePath, type Path } from "./endings";

/**
 * 振り返り（反実仮想）：たどった道の分岐点ごとに「もし〜していたら」の結末を並べ、
 * 結末を分けたポイントを特定する。計算はプログラム（simulatePath）で行い、AIは使わない。
 */

/** 実際の結末と比べて */
export type Compare = "better" | "same" | "worse";

export interface ReflectionAlternative {
  /** 「〜していたら」の文 */
  label: string;
  endingId: EndingId;
  problems: Problem[];
  /** 問題を文にしたもの（無ければ空） */
  problemText: string;
  compare: Compare;
}

export type ReflectionNodeId = "meeting" | "confidential" | "scope" | "publicScope";

export interface ReflectionNode {
  id: ReflectionNodeId;
  /** 分岐点の名前 */
  title: string;
  /** 実際にしたこと */
  actual: string;
  alternatives: ReflectionAlternative[];
}

export interface Reflection {
  endingId: EndingId;
  nodes: ReflectionNode[];
  /** 結末を分けたポイント（1つだけ変えて結果が良くなるもの／良い結果なら、悪くなりえたもの） */
  point: { nodeId: ReflectionNodeId; kind: "better" | "worse"; text: string } | null;
  /** 1つだけ変えても良くならなかった場合の一言 */
  note: string;
}

const RANK: Record<EndingId, number> = { good: 0, normal: 1, bad: 2 };

export function endingLabel(id: EndingId): string {
  return ENDINGS.find((e) => e.id === id)?.label ?? id;
}

function optionLabel(questions: typeof SCOPE_DECISION.questions, qid: string, oid: string | undefined) {
  return questions.find((q) => q.id === qid)?.options.find((o) => o.id === oid)?.label ?? "";
}

export function buildReflection(baseline: ProjectState, path: Path, mailDays: number): Reflection {
  const actualState = simulatePath({ ...baseline }, path);
  const actual = judgeEnding(actualState);

  const alt = (label: string, base: ProjectState, p: Path): ReflectionAlternative => {
    const state = simulatePath(base, p);
    const r = judgeEnding(state);
    const launch = launchDateLabel(state);
    const diff = RANK[r.endingId] - RANK[actual.endingId];
    return {
      label,
      endingId: r.endingId,
      problems: r.problems,
      problemText: r.problems.map((x) => describeProblem(x, launch)).join("／"),
      compare: diff < 0 ? "better" : diff > 0 ? "worse" : "same",
    };
  };

  const nodes: ReflectionNode[] = [];

  // ③ 面談の時間：メールで聞いた日数がなかったら
  if (mailDays > 0) {
    nodes.push({
      id: "meeting",
      title: "山本さんとの面談",
      actual: `面談の時間内に聞ききれず、メールで${mailDays}回質問した（${mailDays}日）`,
      alternatives: [
        alt(
          "面談の時間内に聞きたいことを聞き終えていたら",
          { ...baseline, daysUsed: baseline.daysUsed - mailDays },
          path,
        ),
      ],
    });
  }

  // ① 非公開の論文
  const publicQ = PUBLIC_SCOPE_DECISION.questions[0];
  if (path.confidential === "rework") {
    nodes.push({
      id: "confidential",
      title: "非公開の論文（現場ヒアリング）",
      actual: "事前に記録していなかった → 後から指摘され、手戻り",
      alternatives: publicQ.options.map((o) =>
        alt(
          `鈴木さんから聞いて記録し、判断2で「${o.label}」を選んでいたら`,
          baseline,
          { ...path, confidential: "prepared", publicScope: o.id },
        ),
      ),
    });
  } else {
    nodes.push({
      id: "confidential",
      title: "非公開の論文（現場ヒアリング）",
      actual: "鈴木さんから聞いて、事前に記録していた",
      alternatives: [
        alt("記録していなかったら（後から指摘されて手戻り）", baseline, {
          ...path,
          confidential: "rework",
          publicScope: undefined,
        }),
      ],
    });
  }

  // 判断1：1か所だけ選択を変えていたら
  const scopeAlts: ReflectionAlternative[] = [];
  for (const q of SCOPE_DECISION.questions) {
    for (const o of q.options) {
      if (o.id === path.scope[q.id]) continue;
      const scope: DecisionChoices = { ...path.scope, [q.id]: o.id };
      scopeAlts.push(alt(`${q.short}を「${o.label}」にしていたら`, baseline, { ...path, scope }));
    }
  }
  nodes.push({
    id: "scope",
    title: "判断1（何を入れて、何を後回しにするか）",
    actual: SCOPE_DECISION.questions
      .map((q) => `${q.short}：${optionLabel(SCOPE_DECISION.questions, q.id, path.scope[q.id])}`)
      .join("／"),
    alternatives: scopeAlts,
  });

  // 判断2：ほかの選択肢
  if (path.publicScope) {
    nodes.push({
      id: "publicScope",
      title: "判断2（公開範囲）",
      actual: optionLabel(PUBLIC_SCOPE_DECISION.questions, publicQ.id, path.publicScope),
      alternatives: publicQ.options
        .filter((o) => o.id !== path.publicScope)
        .map((o) => alt(`「${o.label}」を選んでいたら`, baseline, { ...path, publicScope: o.id })),
    });
  }

  // 結末を分けたポイント：一番良くなるもの（同じなら早い分岐点）／良い結果なら一番悪くなるもの
  const all = nodes.flatMap((n) => n.alternatives.map((a) => ({ n, a })));
  const better = all
    .filter(({ a }) => a.compare === "better")
    .sort((x, y) => RANK[x.a.endingId] - RANK[y.a.endingId])[0];
  // 良い結果のときは、いちばん早い分岐点を示す（早い段階の行動が、後の結末に響くことを見せるため）
  const worse = all.find(({ a }) => a.compare === "worse");

  let point: Reflection["point"] = null;
  let note = "";
  if (better) {
    point = {
      nodeId: better.n.id,
      kind: "better",
      text: `結末を分けたポイントは「${better.n.title}」です。${better.a.label}、「${endingLabel(better.a.endingId)}」になっていました。`,
    };
  } else if (actual.endingId === "good" && worse) {
    point = {
      nodeId: worse.n.id,
      kind: "worse",
      text: `気をつけたいポイントは「${worse.n.title}」です。${worse.a.label}、「${endingLabel(worse.a.endingId)}」になっていました。`,
    };
  } else if (actual.endingId !== "good") {
    note = "どれか1か所を変えるだけでは、結果は良くなりませんでした。いくつかの分岐を組み合わせて見直す必要があります。";
  }

  return { endingId: actual.endingId, nodes, point, note };
}
