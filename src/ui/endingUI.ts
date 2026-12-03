import { NPCS } from "../data/npcs";
import { DIFFICULTIES } from "../data/difficulty";
import {
  PUBLIC_SCOPE_DECISION,
  SCOPE_DECISION,
  describeChoices,
} from "../data/decisions";
import { ENDINGS, relationLevel } from "../data/endings";
import {
  BUDGET_MAN_YEN,
  daysLeftToLaunch,
  formatScenarioDate,
  launchDateLabel,
} from "../data/projectState";
import { CONFIDENTIAL_TROUBLE } from "../data/troubles";
import { countMailDays, countMeetingQuestions, getActualPath } from "../game/endings";
import { buildReflection, endingLabel, type Reflection } from "../game/reflection";
import type { GameStore } from "../state/gameStore";

/**
 * 結末の画面。結末と、自分がたどった道（判断・分岐）、プロジェクトの状態を見せる。
 * 最後に「別の道ならどうなったか」（反実仮想の振り返り）を見せる（実験条件で見せないグループもある）。
 */
export class EndingUI {
  private readonly root: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly messageEl: HTMLElement;
  private readonly pathEl: HTMLElement;
  private readonly stateEl: HTMLElement;
  private readonly reflectionEl: HTMLElement;
  private readonly store: GameStore;
  private onClose: (() => void) | null = null;

  constructor(store: GameStore, onExport: () => void) {
    this.store = store;
    this.root = document.getElementById("ending")!;
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel)!;
    this.titleEl = q(".ending-title");
    this.messageEl = q(".ending-message");
    this.pathEl = q(".ending-path");
    this.stateEl = q(".ending-state");
    this.reflectionEl = q(".ending-reflection");
    q(".ending-close").addEventListener("click", () => this.close());
    q(".ending-export").addEventListener("click", onExport);
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  open(onClose?: () => void) {
    const ending = this.store.getEnding();
    if (!ending) return;
    this.onClose = onClose ?? null;
    const def = ENDINGS.find((e) => e.id === ending.endingId);
    this.root.dataset.ending = ending.endingId;
    this.titleEl.textContent = `🏁 結果：${def?.label ?? ""}`;
    this.messageEl.textContent = `佐藤部長「${ending.message}」`;
    this.renderPath();
    this.renderState();
    this.renderReflection();
    this.root.classList.remove("hidden");
  }

  close() {
    if (!this.isOpen) return;
    this.root.classList.add("hidden");
    const callback = this.onClose;
    this.onClose = null;
    callback?.();
  }

  /** あなたの進め方（たどった道） */
  private renderPath() {
    const items: [string, string][] = [];
    const store = this.store;

    const minutes = DIFFICULTIES[store.getSettings().difficulty].meetingMinutes;
    const mailDays = countMailDays(store);
    items.push([
      "山本さんとの面談",
      minutes === null
        ? "時間の制限なし"
        : `面談中に${countMeetingQuestions(store)}回質問${mailDays > 0 ? `、時間が終わったあとメールで${mailDays}回質問（${mailDays}日）` : ""}`,
    ]);

    const scope = store.getDecision(SCOPE_DECISION.id);
    if (scope) {
      items.push(["判断1", describeChoices(SCOPE_DECISION, scope.choices)]);
      items.push(["　理由", scope.reason]);
    }

    const branch = store.getBranch(CONFIDENTIAL_TROUBLE.branchId);
    if (branch) {
      items.push([
        "非公開の論文",
        branch === "prepared"
          ? "鈴木さんから聞いて、事前に記録していた"
          : `事前に記録していなかった → 後から指摘され、手戻り（${CONFIDENTIAL_TROUBLE.rework.change.daysUsed}日）`,
      ]);
    }
    const publicScope = store.getDecision(PUBLIC_SCOPE_DECISION.id);
    if (publicScope) {
      items.push(["判断2", describeChoices(PUBLIC_SCOPE_DECISION, publicScope.choices).replace(/^公開範囲：/, "")]);
      items.push(["　理由", publicScope.reason]);
    } else if (branch === "rework") {
      items.push(["公開範囲", "ひとまず学内限定（見直し）"]);
    }

    const doc = store.getRequirementsDoc();
    if (doc?.submittedAt) {
      const counts = ["高", "中", "低"].map((p) => `${p}${Object.values(doc.priorities).filter((v) => v === p).length}`);
      items.push(["要件定義書", `提出（優先度：${counts.join("・")}）`]);
    }
    const meeting = store.getJointMeeting();
    if (meeting?.finishedAt) {
      const names = meeting.turns.map((t) => NPCS.find((n) => n.id === t.npcId)?.callName ?? t.npcId);
      items.push(["合同会議", `${names.join("・")}の指摘に回答`]);
    }

    this.pathEl.replaceChildren(...items.map(([k, v]) => row(k, v)));
  }

  /** 振り返り（反実仮想）。判断前の状態とたどった道が分かる場合だけ出す */
  private renderReflection() {
    const baseline = this.store.getDecisionBaseline();
    const path = getActualPath(this.store);
    // 実験条件で「振り返りなし」のグループには見せない（データはログに残っている）
    const show = this.store.getSettings().feedback === "on";
    this.reflectionEl.classList.toggle("hidden", !show || !baseline || !path);
    if (!show || !baseline || !path) return;
    const r = buildReflection(baseline, path, countMailDays(this.store));
    renderTree(r, this.reflectionEl.querySelector(".reflection-tree")!, this.reflectionEl.querySelector(".reflection-point")!);
  }

  /** プロジェクトの状態（信頼・協力度は、ここで初めて言葉で見せる） */
  private renderState() {
    const s = this.store.getProjectState();
    const cost = s.budgetEstimate ?? 0;
    const lack = (s.plannedWorkDays ?? 0) - daysLeftToLaunch(s);
    this.stateEl.replaceChildren(
      row("費用の見込み", `${cost}万円（予算${BUDGET_MAN_YEN}万円${cost > BUDGET_MAN_YEN ? `を${cost - BUDGET_MAN_YEN}万円超える` : "に収まる"}）`, cost > BUDGET_MAN_YEN),
      row(
        "日程",
        `今日 ${formatScenarioDate(s.daysUsed)}、開発に${s.plannedWorkDays ?? 0}日（${launchDateLabel(s)}の運用開始に${lack > 0 ? `${lack}日足りない` : `間に合う・余裕${-lack}日`}）`,
        lack > 0,
      ),
      row("山本さんの信頼", relationLevel(s.clientTrust), relationLevel(s.clientTrust) === "低い"),
      row("鈴木さんの協力", relationLevel(s.staffCooperation), relationLevel(s.staffCooperation) === "低い"),
    );
  }
}

/** 分岐点の図（たどった道を縦に並べ、分岐点ごとに「もし〜していたら」を添える） */
function renderTree(r: Reflection, tree: HTMLElement, pointEl: HTMLElement) {
  pointEl.textContent = r.point?.text ?? r.note;
  pointEl.classList.toggle("worse", r.point?.kind === "worse");

  const nodes = r.nodes.map((n) => {
    const el = document.createElement("div");
    el.className = "reflection-node";
    if (r.point?.nodeId === n.id) el.classList.add("point", r.point.kind);
    el.append(text("div", "reflection-title", n.title), text("div", "reflection-actual", n.actual));
    for (const a of n.alternatives) {
      const line = document.createElement("div");
      line.className = `reflection-alt ${a.compare}`;
      const body = text("span", "text", a.label);
      if (a.problemText) body.append(text("span", "problem", a.problemText));
      line.append(
        text("span", "arrow", a.compare === "better" ? "↑" : a.compare === "worse" ? "↓" : "→"),
        body,
        text("span", `reflection-badge ${a.endingId}`, endingLabel(a.endingId)),
      );
      el.append(line);
    }
    return el;
  });

  const end = document.createElement("div");
  end.className = "reflection-node";
  end.append(
    text("div", "reflection-title", "結末"),
    text("span", `reflection-badge ${r.endingId}`, endingLabel(r.endingId)),
  );
  tree.replaceChildren(...nodes, end);
}

function text(tag: string, className: string, value: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = value;
  return el;
}

function row(label: string, value: string, warn = false): HTMLElement {
  const el = document.createElement("div");
  el.className = "ending-row";
  const k = document.createElement("span");
  k.className = "ending-key";
  k.textContent = label;
  const v = document.createElement("span");
  v.className = warn ? "ending-value warn" : "ending-value";
  v.textContent = value;
  el.append(k, v);
  return el;
}
