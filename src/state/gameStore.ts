import { DEFAULT_FEEDBACK, FEEDBACK_GROUPS, type FeedbackCondition } from "../data/feedback";
import type { ChatMessage, ExtractedFact } from "../api/chatTypes";
import { DIFFICULTIES, type Difficulty } from "../data/difficulty";
import { INFO_ITEMS } from "../data/infoItems";
import {
  INITIAL_PROJECT_STATE,
  RELATION_MAX,
  RELATION_MIN,
  type ProjectState,
} from "../data/projectState";

// v1（自動記録方式）からデータ構造を変更したため、キーを変えている
const STORAGE_KEY = "vr-company:save:v2";

export interface StoredMessage extends ChatMessage {
  /** AIが検出した、この発言に含まれる重要情報（ヒント・評価用。プレーヤーには直接見せない） */
  detected?: ExtractedFact[];
}

/** プレーヤーが自分で残した記録 */
export interface NoteRecord {
  id: string;
  /** 見出し（かんたんモードでは選んだ項目名） */
  heading: string;
  summary: string;
  /** かんたんモードで選んだ情報項目 */
  itemId?: string;
  /** 記録元の発言（発言から記録した場合） */
  source?: { npcId: string; messageIndex: number };
  /** AIが記録の文面から検出した重要情報（見出しを自由に書くモードで使う） */
  detected?: ExtractedFact[];
  createdAt: number;
}

/**
 * 行動ログの1件。研究（分岐点の特定・反実仮想の分析）と、教員による確認・評価に使う。
 * 「何が起きたか」を時刻つきで残す。画面の状態（会話・記録）とは別に、消さずに追記していく。
 */
export type LogEvent = {
  /** 時刻（ミリ秒） */
  t: number;
  /** 何回目の挑戦か（データをリセットすると増える） */
  attempt: number;
  /** その時点の業務フェーズ */
  phaseId: string;
} & LogEventBody;

export type LogEventBody =
  | ({ type: "session_start" } & Settings)
  | { type: "talk_open"; npcId: string }
  | { type: "talk_close"; npcId: string }
  | { type: "intro_finished"; npcId: string }
  | { type: "message"; npcId: string; speaker: "player" | "npc"; index: number; text: string }
  | { type: "ai_error"; npcId: string }
  | { type: "detected"; npcId: string; index: number; itemIds: string[] }
  | {
      type: "record_add";
      recordId: string;
      heading: string;
      summary: string;
      itemId?: string;
      source?: { npcId: string; messageIndex: number };
    }
  | { type: "record_detected"; recordId: string; itemIds: string[] }
  | { type: "record_remove"; recordId: string; heading: string }
  | { type: "report"; advancedTo: string[]; message: string }
  | { type: "phase_advance"; from: string; to: string }
  | { type: "notebook_open" }
  | { type: "notebook_close" }
  | ({ type: "setting" } & Settings)
  /** 成果物を提出した（6d） */
  | { type: "deliverable"; deliverableId: string; content: RequirementsDocRecord }
  | { type: "deliverable_open"; deliverableId: string }
  /** 合同会議（6e）：始めた・指摘・回答・受け止め・終わり */
  | { type: "joint_meeting_start"; points: { npcId: string; pointId: string }[] }
  | { type: "joint_meeting_comment"; npcId: string; pointId: string; text: string; fallback: boolean }
  | { type: "joint_meeting_answer"; npcId: string; text: string }
  | { type: "joint_meeting_answer_rejected"; npcId: string; text: string; problem: string }
  | { type: "joint_meeting_reaction"; npcId: string; text: string; fallback: boolean }
  | { type: "joint_meeting_end" }
  /** 判断の理由が文章になっていなくて、はじいたもの（6c） */
  | { type: "reason_rejected"; decisionId: string; reason: string; problem: string }
  | { type: "reset" }
  /** トラブルが起きた（例："schedule"＝② 期間） */
  | {
      type: "trouble";
      troubleId: string;
      /** 行動によって分かれた分岐（例：{ id: "confidential", value: "rework" }） */
      branch?: { id: string; value: string };
      /** 分岐の判定に使った事実（例：聞いたが記録しなかった） */
      evidence?: Record<string, unknown>;
    }
  /** 結末が出た（反実仮想のデータは、書き出すファイルの state.ending に入る） */
  | { type: "ending"; endingId: string; problems: unknown[] }
  /** 判断の画面を開いた（決めずに閉じた回数も分かる） */
  | { type: "decision_open"; decisionId: string }
  | {
      type: "decision";
      decisionId: string;
      /** 質問ごとに選んだ選択肢 */
      choices: Record<string, string>;
      reason: string;
      /** 選んだ内容での見込み（費用・日数）と、決めた時点の残り日数 */
      estimate: { cost: number; days: number; launchDelayDays: number; daysLeft: number };
      /** 画面に見込みをどこまで見せていたか（難易度による） */
      preview: string;
    }
  | {
      type: "state_change";
      /** 何がきっかけか（例："trouble:timeLimit"、"decision:scope:optionId"、"rework:confidential"） */
      cause: string;
      /** 変わった状態の、変化前と変化後 */
      changes: Partial<Record<keyof ProjectState, { from: unknown; to: unknown }>>;
      /** 補足（プレーヤーには見せない） */
      note?: string;
    };

/** 状態の変更内容。数値は「増減」、それ以外は「新しい値」で指定する */
export interface StateChange {
  daysUsed?: number;
  clientMeetingMinutesUsed?: number;
  launchDelayDays?: number;
  clientTrust?: number;
  staffCooperation?: number;
  plannedWorkDays?: number | null;
  budgetEstimate?: number | null;
  risk?: { id: string; status: "found" | "missed" };
}

export interface Settings {
  difficulty: Difficulty;
  hintsEnabled: boolean;
  /** 実験のグループ（URL の ?group=。指定がなければ null） */
  group: string | null;
  /** 結末のあとに振り返り（反実仮想）を見せるか */
  feedback: FeedbackCondition;
}

interface SaveData {
  conversations: Record<string, StoredMessage[]>;
  records: NoteRecord[];
  memo: string;
  settings: Settings;
  /** 部長に進捗を報告・相談した回数（評価に使う） */
  consultCount: number;
  /** 現在の業務フェーズ */
  phaseId: string;
  /** 現在のフェーズで、情報不足のまま相談した回数（助言の段階に使う） */
  phaseConsultCount: number;
  /** フェーズを完了した時刻（評価に使う） */
  phaseHistory: { phaseId: string; completedAt: number }[];
  /** 行動ログ（リセットしても消さない） */
  log: LogEvent[];
  /** 何回目の挑戦か（1から。リセットで増える） */
  attempt: number;
  /** プロジェクトの状態（日程・予算・信頼・協力度・リスク） */
  project: ProjectState;
  /** 判断の結果（判断の id → 選んだ内容と理由） */
  decisions: Record<string, DecisionRecord>;
  /** 成果物：要件定義書（下書き・提出） */
  requirementsDoc: RequirementsDocRecord | null;
  /** 合同会議（始めていなければ null） */
  jointMeeting: JointMeetingRecord | null;
  /** 行動によって分かれた分岐（分岐の id → 値。例：confidential → "rework"） */
  branches: Record<string, string>;
  /** 最初の判断の直前の状態（反実仮想の計算の出発点） */
  decisionBaseline: ProjectState | null;
  /** 結末（出ていなければ null） */
  ending: EndingRecord | null;
}

export interface EndingRecord {
  endingId: string;
  problems: unknown[];
  /** 部長のひとこと */
  message: string;
  /** たどった道（判断と分岐） */
  path: unknown;
  /** 反実仮想のデータ（分岐・判断を1つずつ変えた場合の結末） */
  counterfactuals: unknown;
  decidedAt?: number;
}

/** 成果物：要件定義書（下書きも同じ形で保存する。提出すると submittedAt が入る） */
export interface RequirementsDocRecord {
  purpose: string;
  users: string;
  /** 要件の行 id → 優先度（高・中・低） */
  priorities: Record<string, string>;
  /** 要件の行 id → 根拠・メモ */
  notes: Record<string, string>;
  risks: string;
  submittedAt?: number;
}

/** 合同会議の1人分のやり取り */
export interface JointMeetingTurn {
  npcId: string;
  /** プログラムが選んだ指摘（src/data/jointMeeting.ts） */
  pointId: string;
  /** 指摘の中身（プログラムの文） */
  point: string;
  /** NPCの指摘（AIが言い換えたもの） */
  comment?: string;
  /** プレーヤーの回答 */
  answer?: string;
  /** NPCの受け止め */
  reaction?: string;
}

export interface JointMeetingRecord {
  turns: JointMeetingTurn[];
  startedAt: number;
  finishedAt?: number;
}

export interface DecisionRecord {
  choices: Record<string, string>;
  reason: string;
  decidedAt: number;
}

type Listener = () => void;

/** 見出しの比較用に、空白・括弧などの記号を除く */
const normalize = (text: string) =>
  text.replace(/[\s　「」『』【】（）()［］\[\]・:：、。]/g, "");

const emptyData = (settings?: Settings): SaveData => ({
  conversations: {},
  records: [],
  memo: "",
  settings: settings ?? { difficulty: "normal", hintsEnabled: true, group: null, feedback: DEFAULT_FEEDBACK },
  consultCount: 0,
  phaseId: "",
  phaseConsultCount: 0,
  phaseHistory: [],
  log: [],
  attempt: 1,
  project: structuredClone(INITIAL_PROJECT_STATE),
  decisions: {},
  branches: {},
  decisionBaseline: null,
  ending: null,
  requirementsDoc: null,
  jointMeeting: null,
});

/**
 * 会話履歴・記録・メモ・設定を保持し、ブラウザ（localStorage）に保存する。
 * 将来、サーバー側の学習ログ保存に置き換えやすいよう、データ操作をここに集約する。
 */
export class GameStore {
  private data: SaveData;
  private readonly listeners = new Set<Listener>();

  constructor() {
    this.data = this.load();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // --- 行動ログ ---

  getLog(): readonly LogEvent[] {
    return this.data.log;
  }

  getAttempt(): number {
    return this.data.attempt;
  }

  /** 行動ログに1件追加する（画面の更新は起こさない） */
  logEvent(body: LogEventBody) {
    this.data.log.push({
      t: Date.now(),
      attempt: this.data.attempt,
      phaseId: this.data.phaseId,
      ...body,
    } as LogEvent);
    this.save();
  }

  // --- プロジェクトの状態 ---

  getProjectState(): Readonly<ProjectState> {
    return this.data.project;
  }

  /**
   * 状態を変え、何がきっかけで何が変わったかを行動ログに残す（因果の分析に使う）。
   * @param cause きっかけ（例："trouble:timeLimit"、"decision:scope:optionId"）
   */
  applyStateChange(change: StateChange, cause: string, note?: string) {
    const p = this.data.project;
    const changes: Extract<LogEventBody, { type: "state_change" }>["changes"] = {};
    const clamp = (v: number) => Math.min(RELATION_MAX, Math.max(RELATION_MIN, v));

    const setValue = <K extends keyof ProjectState>(key: K, value: ProjectState[K]) => {
      if (p[key] === value) return;
      changes[key] = { from: p[key], to: value };
      p[key] = value;
    };

    if (change.daysUsed) setValue("daysUsed", Math.max(0, p.daysUsed + change.daysUsed));
    if (change.clientMeetingMinutesUsed) {
      setValue(
        "clientMeetingMinutesUsed",
        Math.max(0, p.clientMeetingMinutesUsed + change.clientMeetingMinutesUsed),
      );
    }
    if (change.launchDelayDays) {
      setValue("launchDelayDays", Math.max(0, p.launchDelayDays + change.launchDelayDays));
    }
    if (change.clientTrust) setValue("clientTrust", clamp(p.clientTrust + change.clientTrust));
    if (change.staffCooperation) {
      setValue("staffCooperation", clamp(p.staffCooperation + change.staffCooperation));
    }
    if (change.plannedWorkDays !== undefined) setValue("plannedWorkDays", change.plannedWorkDays);
    if (change.budgetEstimate !== undefined) setValue("budgetEstimate", change.budgetEstimate);
    if (change.risk) {
      const others = p.risks.filter((r) => r.id !== change.risk!.id);
      const before = p.risks.find((r) => r.id === change.risk!.id);
      if (before?.status !== change.risk.status) {
        changes.risks = { from: before ?? null, to: change.risk };
        p.risks = [...others, change.risk];
      }
    }

    if (Object.keys(changes).length === 0) return;
    this.logEvent({ type: "state_change", cause, changes, note });
    this.commit();
  }

  // --- 判断 ---

  getDecisions(): Readonly<Record<string, DecisionRecord>> {
    return this.data.decisions;
  }

  getDecision(decisionId: string): Readonly<DecisionRecord> | undefined {
    return this.data.decisions[decisionId];
  }

  /** 判断の結果を残す（状態の変化は applyStateChange で別に記録する） */
  recordDecision(
    decisionId: string,
    record: Omit<DecisionRecord, "decidedAt">,
    log: Omit<Extract<LogEventBody, { type: "decision" }>, "type" | "decisionId" | "choices" | "reason">,
  ) {
    this.data.decisions[decisionId] = { ...record, decidedAt: Date.now() };
    this.logEvent({ type: "decision", decisionId, ...record, ...log });
    this.commit();
  }

  // --- 結末 ---

  getDecisionBaseline(): ProjectState | null {
    return this.data.decisionBaseline ? structuredClone(this.data.decisionBaseline) : null;
  }

  /** 最初の判断の直前の状態を残す（すでにあれば何もしない） */
  saveDecisionBaseline() {
    if (this.data.decisionBaseline) return;
    this.data.decisionBaseline = structuredClone(this.data.project);
    this.save();
  }

  getEnding(): Readonly<EndingRecord> | null {
    return this.data.ending;
  }

  recordEnding(ending: EndingRecord) {
    this.data.ending = { ...ending, decidedAt: Date.now() };
    this.logEvent({ type: "ending", endingId: ending.endingId, problems: ending.problems });
    this.commit();
  }

  // --- 成果物：要件定義書 ---

  getRequirementsDoc(): Readonly<RequirementsDocRecord> | null {
    return this.data.requirementsDoc;
  }

  /** 下書きを保存する（ログには残さない。提出したものは変えない） */
  saveRequirementsDraft(doc: RequirementsDocRecord) {
    if (this.data.requirementsDoc?.submittedAt) return;
    this.data.requirementsDoc = { ...structuredClone(doc), submittedAt: undefined };
    this.save();
  }

  submitRequirementsDoc(doc: RequirementsDocRecord) {
    const record = { ...structuredClone(doc), submittedAt: Date.now() };
    this.data.requirementsDoc = record;
    this.logEvent({ type: "deliverable", deliverableId: "requirementsDoc", content: record });
    this.commit();
  }

  // --- 合同会議 ---

  getJointMeeting(): Readonly<JointMeetingRecord> | null {
    return this.data.jointMeeting;
  }

  /** 会議を始める（指摘は始めた時点で決めて保存する。途中で閉じても同じ指摘で続ける） */
  startJointMeeting(turns: JointMeetingTurn[]) {
    if (this.data.jointMeeting) return;
    this.data.jointMeeting = { turns: structuredClone(turns), startedAt: Date.now() };
    this.logEvent({
      type: "joint_meeting_start",
      points: turns.map((t) => ({ npcId: t.npcId, pointId: t.pointId })),
    });
    this.commit();
  }

  /** 1人分のやり取りを更新する（指摘・回答・受け止め） */
  updateJointMeetingTurn(index: number, patch: Pick<JointMeetingTurn, "comment" | "answer" | "reaction">) {
    const turn = this.data.jointMeeting?.turns[index];
    if (!turn || this.data.jointMeeting?.finishedAt) return;
    Object.assign(turn, patch);
    this.commit();
  }

  finishJointMeeting() {
    const meeting = this.data.jointMeeting;
    if (!meeting || meeting.finishedAt) return;
    meeting.finishedAt = Date.now();
    this.logEvent({ type: "joint_meeting_end" });
    this.commit();
  }

  // --- 分岐 ---

  getBranches(): Readonly<Record<string, string>> {
    return this.data.branches;
  }

  getBranch(branchId: string): string | undefined {
    return this.data.branches[branchId];
  }

  /** 分岐を決め、トラブルとして行動ログに残す */
  setBranch(
    troubleId: string,
    branchId: string,
    value: string,
    evidence?: Record<string, unknown>,
  ) {
    this.data.branches[branchId] = value;
    this.logEvent({ type: "trouble", troubleId, branch: { id: branchId, value }, evidence });
    this.commit();
  }

  // --- 会話 ---

  getConversation(npcId: string): readonly StoredMessage[] {
    return this.data.conversations[npcId] ?? [];
  }

  /** @returns 追加した発言のインデックス */
  addMessage(npcId: string, message: ChatMessage): number {
    const list = (this.data.conversations[npcId] ??= []);
    list.push({ speaker: message.speaker, text: message.text });
    this.logEvent({
      type: "message",
      npcId,
      speaker: message.speaker,
      index: list.length - 1,
      text: message.text,
    });
    this.commit();
    return list.length - 1;
  }

  removeLastMessage(npcId: string) {
    this.data.conversations[npcId]?.pop();
    this.commit();
  }

  setDetected(npcId: string, messageIndex: number, facts: ExtractedFact[]) {
    const message = this.data.conversations[npcId]?.[messageIndex];
    if (!message) return;
    message.detected = facts;
    this.logEvent({ type: "detected", npcId, index: messageIndex, itemIds: facts.map((f) => f.itemId) });
    this.commit();
  }

  // --- 記録 ---

  getRecords(): readonly NoteRecord[] {
    return this.data.records;
  }

  getRecordsFromMessage(npcId: string, messageIndex: number): NoteRecord[] {
    return this.data.records.filter(
      (r) => r.source?.npcId === npcId && r.source.messageIndex === messageIndex,
    );
  }

  addRecord(record: Omit<NoteRecord, "id" | "createdAt">): NoteRecord {
    const added: NoteRecord = {
      ...record,
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
    };
    this.data.records.push(added);
    this.logEvent({
      type: "record_add",
      recordId: added.id,
      heading: added.heading,
      summary: added.summary,
      itemId: added.itemId,
      source: added.source,
    });
    this.commit();
    return added;
  }

  setRecordDetected(recordId: string, facts: ExtractedFact[]) {
    const record = this.data.records.find((r) => r.id === recordId);
    if (!record) return;
    record.detected = facts;
    this.logEvent({ type: "record_detected", recordId, itemIds: facts.map((f) => f.itemId) });
    this.commit();
  }

  removeRecord(id: string) {
    const removed = this.data.records.find((r) => r.id === id);
    if (removed) this.logEvent({ type: "record_remove", recordId: id, heading: removed.heading });
    this.data.records = this.data.records.filter((r) => r.id !== id);
    this.commit();
  }

  /**
   * 記録済みとみなせる情報項目。
   * @param includeDetected true なら、見出しの一致とAIの判定結果（記録の文面・記録元の発言）も数える
   *   （見出しを自由に書くモード用）。false なら項目を選んで記録したものだけ
   */
  getCoveredItemIds(includeDetected: boolean): Set<string> {
    const covered = new Set<string>();
    for (const r of this.data.records) {
      if (r.itemId) covered.add(r.itemId);
      if (includeDetected) {
        // AIを使わない安全策：見出しに項目名が含まれていれば記録済みとみなす
        // （部長の3段階目の助言で項目名が分かるため、必ず最後まで進められる）
        const heading = normalize(r.heading);
        for (const item of INFO_ITEMS) {
          if (heading.includes(normalize(item.label))) covered.add(item.id);
        }
        for (const f of r.detected ?? []) covered.add(f.itemId);
      }
      if (includeDetected && r.source) {
        const message = this.data.conversations[r.source.npcId]?.[r.source.messageIndex];
        for (const f of message?.detected ?? []) covered.add(f.itemId);
      }
    }
    return covered;
  }

  // --- メモ ---

  getMemo(): string {
    return this.data.memo;
  }

  setMemo(memo: string) {
    this.data.memo = memo;
    this.save();
  }

  // --- 設定 ---

  getSettings(): Readonly<Settings> {
    return this.data.settings;
  }

  /**
   * 実験のグループを設定する（URL の ?group= があるときだけ呼ぶ）。
   * 指定がない日に開き直しても、前のグループのまま続く。
   */
  setGroup(group: string) {
    const feedback = FEEDBACK_GROUPS[group];
    if (!feedback) return;
    const s = this.data.settings;
    if (s.group === group && s.feedback === feedback) return;
    s.group = group;
    s.feedback = feedback;
    this.logEvent({ type: "setting", ...s });
    this.commit();
  }

  /** 難易度を変更し、💡ヒントを難易度の初期状態に合わせる */
  setDifficulty(difficulty: Difficulty) {
    this.data.settings.difficulty = difficulty;
    this.data.settings.hintsEnabled = DIFFICULTIES[difficulty].defaultHints;
    this.logEvent({ type: "setting", ...this.data.settings });
    this.commit();
  }

  // --- 部長への相談 ---

  getConsultCount(): number {
    return this.data.consultCount;
  }

  /** 情報不足のまま相談した回数を1増やし、助言の段階（1〜3）を返す */
  incrementConsultCount(): number {
    this.data.consultCount++;
    this.data.phaseConsultCount++;
    this.commit();
    return Math.min(this.data.phaseConsultCount, 3);
  }

  /** 報告して次に進んだ場合も、相談回数として記録する */
  countReport() {
    this.data.consultCount++;
    this.commit();
  }

  // --- フェーズ ---

  getPhaseId(): string {
    return this.data.phaseId;
  }

  getPhaseHistory(): readonly { phaseId: string; completedAt: number }[] {
    return this.data.phaseHistory;
  }

  /** 現在のフェーズを完了し、次のフェーズに移る */
  advancePhase(nextPhaseId: string) {
    this.logEvent({ type: "phase_advance", from: this.data.phaseId, to: nextPhaseId });
    this.data.phaseHistory.push({
      phaseId: this.data.phaseId,
      completedAt: Date.now(),
    });
    this.data.phaseId = nextPhaseId;
    this.data.phaseConsultCount = 0;
    this.commit();
  }

  initPhase(phaseId: string) {
    if (this.data.phaseId) return;
    this.data.phaseId = phaseId;
    this.save();
  }

  setHintsEnabled(enabled: boolean) {
    this.data.settings.hintsEnabled = enabled;
    this.logEvent({ type: "setting", ...this.data.settings });
    this.commit();
  }

  /**
   * 会話・記録・メモを消して最初からやり直す（設定は残す）。
   * 行動ログは消さず、挑戦回数を1増やす（2回目の挑戦も研究・評価の材料になるため）。
   */
  reset() {
    const { log, attempt, settings } = this.data;
    this.data = { ...emptyData(settings), log, attempt: attempt + 1 };
    this.logEvent({ type: "reset" });
    this.commit();
  }

  private commit() {
    this.save();
    for (const listener of this.listeners) listener();
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (err) {
      console.warn("保存に失敗しました", err);
    }
  }

  private load(): SaveData {
    const data = emptyData();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        return {
          conversations: parsed.conversations ?? data.conversations,
          records: parsed.records ?? data.records,
          memo: parsed.memo ?? data.memo,
          settings: { ...data.settings, ...parsed.settings },
          consultCount: parsed.consultCount ?? 0,
          phaseId: parsed.phaseId ?? data.phaseId,
          phaseConsultCount: parsed.phaseConsultCount ?? 0,
          phaseHistory: parsed.phaseHistory ?? [],
          log: parsed.log ?? [],
          attempt: parsed.attempt ?? 1,
          project: { ...data.project, ...parsed.project },
          decisions: parsed.decisions ?? {},
          branches: parsed.branches ?? {},
          decisionBaseline: parsed.decisionBaseline ?? null,
          ending: parsed.ending ?? null,
          requirementsDoc: parsed.requirementsDoc ?? null,
          jointMeeting: parsed.jointMeeting ?? null,
        };
      }
    } catch (err) {
      console.warn("保存データを読み込めませんでした", err);
    }
    return data;
  }
}
