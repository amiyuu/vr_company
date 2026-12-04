import { requestNpcReplyDetail } from "../api/chatClient";
import type { ChatMessage } from "../api/chatTypes";
import {
  MEETING_ANSWER_MIN_LENGTH,
  MEETING_MANAGER_LINES,
  MEETING_SPEAKERS,
} from "../data/jointMeeting";
import { NPCS } from "../data/npcs";
import { formatScenarioDate } from "../data/projectState";
import { startJointMeeting, summarizeRequirementsDoc } from "../game/jointMeeting";
import { checkReason } from "../game/reasonCheck";
import type { GameStore, JointMeetingTurn } from "../state/gameStore";

const MANAGER_ID = "manager";
/** AIに渡す、新人の説明（要件定義書は system 側で渡すので、ここは短い一言） */
const PRESENTATION = "要件定義書の内容は以上です。気になる点があれば教えてください。";

const nameOf = (npcId: string) => NPCS.find((n) => n.id === npcId)?.name ?? npcId;
const callNameOf = (npcId: string) => NPCS.find((n) => n.id === npcId)?.callName ?? npcId;

interface Line {
  speaker: string;
  text: string;
  kind: "manager" | "npc" | "player";
}

/**
 * 合同会議（6e）の画面。部長が順に指名し、各NPCが指摘 → プレーヤーが回答 → NPCが受け止める。
 * 進み具合は保存データ（jointMeeting）から毎回組み立てるので、途中で閉じても続きから再開できる。
 */
export class JointMeetingUI {
  private readonly root: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly inputRow: HTMLElement;
  private readonly inputLabel: HTMLElement;
  private readonly answerEl: HTMLTextAreaElement;
  private readonly errorEl: HTMLElement;
  private readonly submitBtn: HTMLButtonElement;
  private readonly retryBtn: HTMLButtonElement;
  private readonly finishBtn: HTMLButtonElement;
  private readonly store: GameStore;
  /** AIの返答を待っている人（null なら待っていない） */
  private waitingFor: string | null = null;
  private onFinish: (() => void) | null = null;
  private onResult: (() => void) | null = null;

  constructor(store: GameStore) {
    this.store = store;
    this.root = document.getElementById("jmeeting")!;
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel)!;
    this.logEl = q(".jmeeting-log");
    this.inputRow = q(".jmeeting-input");
    this.inputLabel = q(".jmeeting-input-label");
    this.answerEl = q(".jmeeting-answer");
    this.errorEl = q(".jmeeting-error");
    this.submitBtn = q(".jmeeting-submit");
    this.retryBtn = q(".jmeeting-retry");
    this.finishBtn = q(".jmeeting-finish");
    q(".jmeeting-cancel").addEventListener("click", () => this.close());
    this.submitBtn.addEventListener("click", () => this.submitAnswer());
    this.retryBtn.addEventListener("click", () => void this.advance());
    this.finishBtn.addEventListener("click", () => {
      const onResult = this.onResult;
      this.close();
      onResult?.();
    });
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  /**
   * @param onFinish 全員とのやり取りが終わったとき（結末を判定する）
   * @param onResult 「結果を見る」を押したとき（結末の画面を出す）
   */
  open(onFinish: () => void, onResult: () => void) {
    this.onFinish = onFinish;
    this.onResult = onResult;
    startJointMeeting(this.store);
    this.answerEl.value = "";
    this.errorEl.textContent = "";
    this.root.classList.remove("hidden");
    this.render();
    void this.advance();
  }

  close() {
    this.root.classList.add("hidden");
    this.onFinish = null;
    this.onResult = null;
  }

  /** 次にすることを進める（AIの指摘・受け止めを取りに行く／回答を待つ／会議を終える） */
  private async advance() {
    const meeting = this.store.getJointMeeting();
    if (!meeting || this.waitingFor || !this.isOpen) return;
    this.retryBtn.classList.add("hidden");
    this.errorEl.textContent = "";

    const index = meeting.turns.findIndex((t) => !t.comment || !t.answer || !t.reaction);
    if (index === -1) {
      if (!meeting.finishedAt) this.onFinish?.();
      this.render();
      return;
    }
    const turn = meeting.turns[index];
    if (turn.comment && !turn.answer) {
      this.render();
      this.answerEl.focus();
      return;
    }
    const stage = turn.comment ? "reaction" : "comment";
    this.waitingFor = turn.npcId;
    this.render();
    try {
      const { reply, usedFallback } = await requestNpcReplyDetail(turn.npcId, this.historyFor(turn), {
        today: formatScenarioDate(this.store.getProjectState().daysUsed),
        jointMeeting: { stage, docSummary: summarizeRequirementsDoc(this.store), point: turn.point },
      });
      this.waitingFor = null;
      if (stage === "comment") {
        this.store.updateJointMeetingTurn(index, { comment: reply });
        this.store.logEvent({
          type: "joint_meeting_comment",
          npcId: turn.npcId,
          pointId: turn.pointId,
          text: reply,
          fallback: usedFallback,
        });
      } else {
        this.store.updateJointMeetingTurn(index, { reaction: reply });
        this.store.logEvent({
          type: "joint_meeting_reaction",
          npcId: turn.npcId,
          text: reply,
          fallback: usedFallback,
        });
      }
      void this.advance();
    } catch (err) {
      console.error(err);
      this.waitingFor = null;
      this.store.logEvent({ type: "ai_error", npcId: turn.npcId });
      this.render();
      this.errorEl.textContent =
        "AIに接続できませんでした。サーバーとAIが起動しているか確認して、「もう一度」を押してください。";
      this.retryBtn.classList.remove("hidden");
    }
  }

  private historyFor(turn: JointMeetingTurn): ChatMessage[] {
    const history: ChatMessage[] = [{ speaker: "player", text: PRESENTATION }];
    if (turn.comment) history.push({ speaker: "npc", text: turn.comment });
    if (turn.answer) history.push({ speaker: "player", text: turn.answer });
    return history;
  }

  private submitAnswer() {
    const meeting = this.store.getJointMeeting();
    if (!meeting || this.waitingFor) return;
    const index = meeting.turns.findIndex((t) => t.comment && !t.answer);
    if (index === -1) return;
    const npcId = meeting.turns[index].npcId;
    const text = this.answerEl.value.trim();
    const check = checkReason(text, MEETING_ANSWER_MIN_LENGTH, "回答", "指摘について、どう考えるか・どうするか");
    if (!check.ok) {
      this.errorEl.textContent = check.message ?? "";
      if (check.problem !== "short") {
        this.store.logEvent({ type: "joint_meeting_answer_rejected", npcId, text, problem: check.problem! });
      }
      return;
    }
    this.answerEl.value = "";
    this.store.updateJointMeetingTurn(index, { answer: text });
    this.store.logEvent({ type: "joint_meeting_answer", npcId, text });
    void this.advance();
  }

  /** 保存データから、会議のやり取りを組み立てる */
  private lines(): Line[] {
    const meeting = this.store.getJointMeeting();
    if (!meeting) return [];
    const manager = (text: string): Line => ({ speaker: nameOf(MANAGER_ID), text, kind: "manager" });
    const lines: Line[] = [manager(MEETING_MANAGER_LINES.opening)];
    meeting.turns.forEach((turn, i) => {
      const prev = meeting.turns[i - 1];
      // 前の人とのやり取りが終わってから、次の人を指名する
      if (i > 0 && !prev?.reaction) return;
      const call = MEETING_SPEAKERS.find((s) => s.npcId === turn.npcId)?.call ?? "";
      lines.push(manager(call));
      if (turn.comment) lines.push({ speaker: nameOf(turn.npcId), text: turn.comment, kind: "npc" });
      if (turn.answer) lines.push({ speaker: "あなた", text: turn.answer, kind: "player" });
      if (turn.reaction) lines.push({ speaker: nameOf(turn.npcId), text: turn.reaction, kind: "npc" });
    });
    const ending = this.store.getEnding();
    if (meeting.finishedAt) {
      lines.push(manager(MEETING_MANAGER_LINES.closing + (ending?.message ?? "")));
    }
    return lines;
  }

  private render() {
    const meeting = this.store.getJointMeeting();
    const els = this.lines().map((line) => {
      const el = document.createElement("div");
      el.className = `jmeeting-line jmeeting-${line.kind}`;
      const name = document.createElement("div");
      name.className = "jmeeting-speaker";
      name.textContent = line.speaker;
      el.append(name, line.text);
      return el;
    });
    if (this.waitingFor) {
      const el = document.createElement("div");
      el.className = "jmeeting-line jmeeting-waiting";
      el.textContent = `${nameOf(this.waitingFor)}が話しています…`;
      els.push(el);
    }
    this.logEl.replaceChildren(...els);
    this.logEl.scrollTop = this.logEl.scrollHeight;

    const answering = meeting?.turns.find((t) => t.comment && !t.answer);
    const finished = Boolean(meeting?.finishedAt);
    this.inputRow.classList.toggle("hidden", !answering || finished);
    if (answering) this.inputLabel.textContent = `${callNameOf(answering.npcId)}への回答`;
    this.submitBtn.disabled = Boolean(this.waitingFor);
    this.finishBtn.classList.toggle("hidden", !finished);
  }
}
