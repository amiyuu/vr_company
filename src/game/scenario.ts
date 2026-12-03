import { REQUIREMENTS_DOC_BUTTON } from "../data/requirementsDoc";
import { isRequirementsDocSubmitted } from "./requirementsDoc";
import { DIFFICULTIES } from "../data/difficulty";
import { INFO_ITEMS, type InfoItem } from "../data/infoItems";
import { NPCS } from "../data/npcs";
import { PHASES, type Phase } from "../data/scenario";
import { DECISIONS } from "../data/decisions";
import { CONFIDENTIAL_TROUBLE } from "../data/troubles";
import { finalizeEnding } from "./endings";
import { MEETING_MANAGER_LINES } from "../data/jointMeeting";
import { needsJointMeeting } from "./jointMeeting";
import { daysLeftToLaunch, launchDateLabel } from "../data/projectState";
import type { GameStore } from "../state/gameStore";

/**
 * シナリオ進行管理。フェーズの判定・遷移と、上司への報告に対する返答をプログラムで決める。
 * AIの会話内容に依存せず、条件を満たせば必ず次へ進めるようにする。
 */

/** 1回の助言で触れる項目の数 */
const ITEMS_PER_ADVICE = 2;

const callName = (id: string) => NPCS.find((n) => n.id === id)?.callName ?? id;

export function initScenario(store: GameStore) {
  store.initPhase(PHASES[0].id);
  // 5d より前の保存データ：最後のフェーズ「ヒアリング完了」は「調整・判断」に置き換えた
  if (store.getPhaseId() === "hearingDone") advanceTo(store, PHASES.find((p) => p.id === "adjustment")!);
  // 既に部長の説明を聞き終えている保存データ（Step 4 以前）への対応
  syncIntroPhases(store);
}

/** 次のフェーズに移る。フェーズの始まりにトラブルがあれば行動ログに残す */
function advanceTo(store: GameStore, next: Phase) {
  store.advancePhase(next.id);
  if (next.troubleOnStart) store.logEvent({ type: "trouble", troubleId: next.troubleOnStart });
}

/**
 * 判断がもう済んでいるか。分岐の条件を満たさない判断（例：手戻りになったときの判断2）は、
 * 分岐が決まった時点で「判断しない」＝済んだとみなす。
 */
function isDecisionSettled(store: GameStore, decisionId: string): boolean {
  if (store.getDecision(decisionId)) return true;
  const req = DECISIONS.find((d) => d.id === decisionId)?.requiresBranch;
  if (!req) return false;
  const branch = store.getBranch(req.id);
  return branch !== undefined && branch !== req.value;
}

/** 今のフェーズで、次に決める判断（なければ null） */
export function getPendingDecisionId(store: GameStore): string | null {
  const { completion } = getCurrentPhase(store);
  if (completion.type !== "decision") return null;
  return completion.decisionIds.find((id) => !isDecisionSettled(store, id)) ?? null;
}

/** 画面に出す「次にやること」（判断の途中では、次の判断に合わせて変える） */
export function getObjective(store: GameStore): string {
  const phase = getCurrentPhase(store);
  if (store.getEnding() && phase.objectiveAfterEnding) return phase.objectiveAfterEnding;
  const pending = getPendingDecisionId(store);
  return (pending && phase.decisionObjectives?.[pending]) || phase.objective;
}

/**
 * ① 食い違い：判断1を決めたあと、それまでに「非公開の論文」を記録できていたかで分岐する。
 * @returns 部長が伝えること（分岐しなかったら空）
 */
function resolveConfidentialTrouble(store: GameStore, decisionId: string): string {
  const t = CONFIDENTIAL_TROUBLE;
  if (decisionId !== t.afterDecision || store.getBranch(t.branchId)) return "";

  const recorded = coveredItemIds(store).has(t.itemId);
  // 分析用：現場から聞いてはいたが、記録しなかった場合を見分ける
  const heard = NPCS.some((npc) =>
    store.getConversation(npc.id).some((m) => m.detected?.some((f) => f.itemId === t.itemId)),
  );
  const evidence = { recorded, heard };

  if (recorded) {
    store.setBranch(t.troubleId, t.branchId, t.prepared.value, evidence);
    store.applyStateChange(
      { risk: { id: t.itemId, status: "found" } },
      `branch:${t.branchId}:${t.prepared.value}`,
    );
    return t.prepared.message;
  }
  store.setBranch(t.troubleId, t.branchId, t.rework.value, evidence);
  store.applyStateChange(
    { ...t.rework.change, risk: { id: t.itemId, status: "missed" } },
    `rework:${t.branchId}`,
    t.rework.note,
  );
  // 手戻りで日程を使った結果、運用開始に間に合わなくなった場合は伝える
  const state = store.getProjectState();
  const lack = (state.plannedWorkDays ?? 0) - daysLeftToLaunch(state);
  const late = lack > 0 ? `この見直しの分、${launchDateLabel(state)}の運用開始に${lack}日足りなくなりました。` : "";
  return t.rework.message + late;
}

/**
 * 判断を決めたあとに呼ぶ。行動で分かれるトラブルを判定し、判断がすべて済んだらフェーズを次に進める。
 * @returns 上司のひとこと（トラブル・次の指示）と、新しく始まったフェーズ
 */
export function onDecisionMade(store: GameStore, decisionId: string): ReportResult {
  const messages = [resolveConfidentialTrouble(store, decisionId)];
  const phase = getCurrentPhase(store);
  const next = nextPhase(phase);
  if (!next || phase.completion.type !== "decision" || getPendingDecisionId(store)) {
    return { message: messages.join(""), advancedTo: [] };
  }
  advanceTo(store, next);
  messages.push(phase.completionMessage ?? "");
  return { message: messages.join(""), advancedTo: [next] };
}

/**
 * 要件定義書を提出したとき：結末を判定する。
 * @returns 部長の返答（受け取りの一言＋結末のひとこと）
 */
/** 要件定義書を提出したとき：結末はまだ出さず、合同会議へ案内する（6e） */
export function onRequirementsDocSubmitted(store: GameStore): ReportResult {
  store.countReport();
  return { message: MEETING_MANAGER_LINES.received, advancedTo: [] };
}

/** 合同会議を終えたとき：結末を判定して記録する（会議の内容は結末を変えない） */
export function onJointMeetingFinished(store: GameStore): string {
  const message = finalizeEnding(store);
  store.finishJointMeeting();
  return message;
}

/**
 * 開発・確認用（?debug のときだけ画面に出す）：指定したフェーズまで一気に進める。
 * 途中のフェーズの記録はしない。進めたことは行動ログ（phase_advance）に残る。
 */
export function debugJumpToPhase(store: GameStore, phaseId: string): Phase[] {
  const target = PHASES.findIndex((p) => p.id === phaseId);
  const advanced: Phase[] = [];
  while (PHASES.findIndex((p) => p.id === store.getPhaseId()) < target) {
    const next = nextPhase(getCurrentPhase(store));
    if (!next) break;
    advanceTo(store, next);
    advanced.push(next);
  }
  return advanced;
}

export function getCurrentPhase(store: GameStore): Phase {
  return PHASES.find((p) => p.id === store.getPhaseId()) ?? PHASES[0];
}

export function getPhaseNumber(store: GameStore): { index: number; total: number } {
  const index = PHASES.findIndex((p) => p.id === getCurrentPhase(store).id);
  return { index: index + 1, total: PHASES.length };
}

function isLastPhase(phase: Phase): boolean {
  return PHASES[PHASES.length - 1].id === phase.id;
}

function nextPhase(phase: Phase): Phase | null {
  const index = PHASES.findIndex((p) => p.id === phase.id);
  return PHASES[index + 1] ?? null;
}

function coveredItemIds(store: GameStore): Set<string> {
  const { difficulty } = store.getSettings();
  return store.getCoveredItemIds(DIFFICULTIES[difficulty].recordMode === "free");
}

/** 現在のフェーズで、まだ記録できていない情報項目 */
export function getMissingItems(store: GameStore, phase = getCurrentPhase(store)): InfoItem[] {
  const covered = coveredItemIds(store);
  return phase.requiredItems
    .filter((id) => !covered.has(id))
    .map((id) => INFO_ITEMS.find((item) => item.id === id)!)
    .filter(Boolean);
}

export function getPhaseProgress(store: GameStore): { done: number; total: number } {
  const phase = getCurrentPhase(store);
  const total = phase.requiredItems.length;
  return { done: total - getMissingItems(store, phase).length, total };
}

/** 説明を聞き終えたことで完了するフェーズを進める */
function syncIntroPhases(store: GameStore): Phase[] {
  const advanced: Phase[] = [];
  for (;;) {
    const phase = getCurrentPhase(store);
    const next = nextPhase(phase);
    if (
      !next ||
      phase.completion.type !== "introDone" ||
      store.getConversation(phase.completion.npcId).length === 0
    ) {
      break;
    }
    store.advancePhase(next.id);
    advanced.push(next);
  }
  return advanced;
}

/**
 * NPCの最初の説明（固定セリフ）を聞き終えたときに呼ぶ。
 * @returns 新しく始まったフェーズ
 */
export function onIntroFinished(store: GameStore): Phase[] {
  return syncIntroPhases(store);
}

export interface ReportResult {
  /** 上司の返答 */
  message: string;
  /** 報告により新しく始まったフェーズ */
  advancedTo: Phase[];
  /** 結末の画面を出すか */
  showEnding?: boolean;
}

/**
 * 上司への進捗報告・相談。
 * - 現在のフェーズの情報が揃っていれば次のフェーズへ進める（先のフェーズの情報も揃っていれば続けて進める）
 * - 足りなければ、相談するたびに具体的になる助言を返す
 */
export function reportToManager(store: GameStore): ReportResult {
  const advancedTo: Phase[] = [];
  const messages: string[] = [];

  for (;;) {
    const phase = getCurrentPhase(store);
    const next = nextPhase(phase);
    if (!next || phase.completion.type !== "report" || getMissingItems(store, phase).length > 0) {
      break;
    }
    if (phase.completionMessage) messages.push(phase.completionMessage);
    advanceTo(store, next);
    advancedTo.push(next);
  }

  if (advancedTo.length > 0) {
    store.countReport();
    if (advancedTo.length > 1) {
      messages.splice(
        0,
        messages.length,
        `報告ありがとう。${advancedTo.length}つの段階の情報が、もう集まっているようですね。手際がいいですね。`,
        messages[messages.length - 1],
      );
    }
    return { message: messages.join(""), advancedTo };
  }

  const phase = getCurrentPhase(store);
  if (isLastPhase(phase)) {
    // 最後のフェーズ：要件定義書を提出すると結末を判定する（報告すると、同じ結果をもう一度見せる）
    if (!isRequirementsDocSubmitted(store) && !store.getEnding()) {
      return {
        message: `判断した内容をもとに、要件定義書をまとめてください。「${REQUIREMENTS_DOC_BUTTON}」から作れます。要件一覧とスケジュールの表は下書きを用意してあるので、目的・利用者・優先度・リスクを書いてくださいね。`,
        advancedTo,
      };
    }
    // 要件定義書は出したが、合同会議をまだ終えていない
    if (needsJointMeeting(store)) return { message: MEETING_MANAGER_LINES.reminder, advancedTo };
    store.countReport();
    return { message: finalizeEnding(store), advancedTo, showEnding: true };
  }
  if (phase.completion.type === "decision") {
    const pending = getPendingDecisionId(store);
    const button = DECISIONS.find((d) => d.id === pending)?.buttonLabel ?? "";
    return {
      message:
        pending === "scope"
          ? `田中さんの概算をもとに、何を入れて何を後回しにするか決めてください。案が決まったら、「${button}」から理由と一緒に伝えてくださいね。`
          : `公開範囲をどうするか決めてください。山本さんと鈴木さん、それぞれの立場を考えてみましょう。決まったら、「${button}」から理由と一緒に伝えてくださいね。`,
      advancedTo,
    };
  }
  if (phase.completion.type !== "report") {
    return { message: "まずは私の説明を最後まで聞いてくださいね。", advancedTo };
  }

  return { message: buildAdvice(store, getMissingItems(store, phase)), advancedTo };
}

/** 情報が足りないときの助言。相談するたびに具体的になる（1：大まか → 2：観点 → 3：項目名と聞く相手） */
function buildAdvice(store: GameStore, missing: InfoItem[]): string {
  const level = store.incrementConsultCount();
  const targets = missing.slice(0, ITEMS_PER_ADVICE);

  if (level === 1) {
    const people = [
      ...new Set(
        missing.flatMap((item) => item.sources).filter((id) => id !== "manager"),
      ),
    ].map(callName);
    return `報告ありがとう。でも、まだ確認できていないことがありそうですね。${people.join("、")}に、もう少し話を聞いてみてはどうでしょう。聞いた内容は業務ノートに記録しておいてくださいね。`;
  }

  if (level === 2) {
    const questions = targets.map((item) => `「${item.question}」`).join("や");
    return `なるほど。例えば${questions}は確認できましたか？ 要件を決めるうえで大事な観点です。誰に聞けば分かりそうか、考えてみてください。`;
  }

  // 聞く相手が同じ項目はまとめる（例：「想定利用者」と「対象データ」は山本さん）
  const byPerson = new Map<string, string[]>();
  for (const item of targets) {
    const who = item.sources
      .filter((id) => id !== "manager")
      .map(callName)
      .join("か");
    byPerson.set(who, [...(byPerson.get(who) ?? []), `「${item.label}」`]);
  }
  const details = [...byPerson]
    .map(([who, labels]) => `${labels.join("と")}は${who}`)
    .join("、");
  const rest =
    missing.length > targets.length
      ? `ほかにも、まだ記録できていない情報が${missing.length - targets.length}つあります。`
      : "";
  // 見出しを自分で書くモードでは、項目名を見出しにすれば必ず記録済みになる（安全策）
  const headingTip =
    DIFFICULTIES[store.getSettings().difficulty].recordMode === "free"
      ? `記録するときは、見出しを${targets.map((item) => `「${item.label}」`).join("や")}にしておくと整理しやすいですよ。`
      : "";
  return `まだ記録できていない情報がありますね。${details}に聞いてみてください。${headingTip}${rest}`;
}
