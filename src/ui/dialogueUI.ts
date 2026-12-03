import type { NpcDefinition } from "../data/npcs";
import { requestNpcReply } from "../api/chatClient";
import type { GameStore } from "../state/gameStore";
import { renderMessages } from "./messageList";
import { getMessageHint } from "../game/hints";
import type { RecordSource } from "./recordForm";
import { commitQuestion, getMeetingStatus, previewQuestion } from "../game/meeting";
import { DAYS_PER_MAIL_QUESTION, MEETING_LOW_MINUTES, MINUTES_PER_QUESTION } from "../data/meeting";
import { formatScenarioDate } from "../data/projectState";

export interface DialogueCallbacks {
  /** NPCがAIで返答したとき（情報抽出に利用） */
  onExchange(
    npc: NpcDefinition,
    question: string,
    reply: string,
    replyIndex: number,
  ): void;
  /** 「業務ノート」ボタンが押されたとき */
  onNotebookButton(): void;
  /** 発言の「📌 記録」が押されたとき */
  onRecord(source: RecordSource): void;
  /** 進捗の報告・相談をしたとき。上司の返答を返す */
  onConsult(npc: NpcDefinition): string;
  /** 最初の固定セリフを聞き終えたとき */
  onIntroFinished(npc: NpcDefinition): void;
  /** AIに伝える現在の業務の状況 */
  getProgress(): { phaseTitle: string; objective: string };
  /** 上司との会話に出す「判断を決める」ボタンの文言（まだ決めていない判断がなければ null） */
  getPendingDecisionLabel(): string | null;
  /** 「判断を決める」が押されたとき */
  onDecide(npc: NpcDefinition): void;
}

type Phase = "intro" | "chat";

/**
 * 会話ウィンドウ。
 * - intro：NPCの最初の固定セリフをページ送りで表示（戻る／次へ）
 * - chat ：自由入力でAI NPCと会話。履歴はスクロールで見返せる
 * 会話履歴は GameStore に保存する。
 */
export class DialogueUI {
  private readonly root: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly roleEl: HTMLElement;
  private readonly textEl: HTMLElement;
  private readonly logEl: HTMLElement;
  private readonly inputRow: HTMLElement;
  private readonly inputEl: HTMLInputElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly backButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly hintEl: HTMLElement;
  private readonly actionsRow: HTMLElement;
  private readonly consultButton: HTMLButtonElement;
  private readonly decideButton: HTMLButtonElement;
  private readonly meetingEl: HTMLElement;

  private readonly store: GameStore;
  private readonly callbacks: DialogueCallbacks;
  private npc: NpcDefinition | null = null;
  private phase: Phase = "intro";
  private index = 0;
  /** 返答待ちのNPC（NPCごとに管理） */
  private readonly pending = new Set<string>();
  private errorMessage: string | null = null;
  private onClose: (() => void) | null = null;

  constructor(store: GameStore, callbacks: DialogueCallbacks) {
    this.store = store;
    this.callbacks = callbacks;
    this.root = document.getElementById("dialogue")!;
    const q = <T extends HTMLElement>(sel: string) =>
      this.root.querySelector<T>(sel)!;
    this.nameEl = q(".dialogue-name");
    this.roleEl = q(".dialogue-role");
    this.textEl = q(".dialogue-text");
    this.logEl = q(".dialogue-log");
    this.inputRow = q(".dialogue-input");
    this.inputEl = q<HTMLInputElement>(".dialogue-input input");
    this.sendButton = q<HTMLButtonElement>(".dialogue-send");
    this.backButton = q<HTMLButtonElement>(".dialogue-back");
    this.nextButton = q<HTMLButtonElement>(".dialogue-next");
    this.hintEl = q(".dialogue-hint");
    this.actionsRow = q(".dialogue-actions");
    this.consultButton = q<HTMLButtonElement>(".dialogue-consult");
    this.meetingEl = q(".dialogue-meeting");
    this.consultButton.addEventListener("click", () => this.consult());
    this.decideButton = q<HTMLButtonElement>(".dialogue-decide");
    this.decideButton.addEventListener("click", () => {
      if (this.npc && this.phase === "chat" && !this.isWaiting) this.callbacks.onDecide(this.npc);
    });

    this.textEl.addEventListener("click", () => this.next());
    this.nextButton.addEventListener("click", () => this.next());
    this.backButton.addEventListener("click", () => this.back());
    this.sendButton.addEventListener("click", () => void this.send());
    q(".dialogue-close").addEventListener("click", () => this.close());
    q(".dialogue-notebook").addEventListener("click", () =>
      this.callbacks.onNotebookButton(),
    );
    // ボタンにフォーカスが残ると、Enter/Spaceで二重に反応するため防ぐ
    for (const button of this.root.querySelectorAll("button")) {
      button.addEventListener("mousedown", (e) => e.preventDefault());
    }
    this.inputEl.addEventListener("keydown", (e) => {
      // 日本語入力の変換確定のEnterでは送信しない
      if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        void this.send();
      }
    });

    // ヒントの判定結果や記録の追加を、表示中の会話に反映する
    store.subscribe(() => {
      if (this.isOpen && this.phase === "chat") {
        this.renderLog();
        this.renderMeeting();
        this.renderDecideButton();
      }
    });
  }

  private get isWaiting(): boolean {
    return !!this.npc && this.pending.has(this.npc.id);
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  /** 会話履歴が空なら、最初の固定セリフから始める */
  open(npc: NpcDefinition, onClose: () => void) {
    this.npc = npc;
    this.onClose = onClose;
    this.errorMessage = null;
    this.inputEl.value = "";
    this.nameEl.textContent = npc.name;
    this.roleEl.textContent = npc.role;
    this.root.classList.remove("hidden");

    if (this.store.getConversation(npc.id).length === 0) {
      this.phase = "intro";
      this.index = 0;
    } else {
      this.phase = "chat";
    }
    this.render();
  }

  close() {
    if (!this.isOpen) return;
    this.root.classList.add("hidden");
    this.inputEl.blur();
    const callback = this.onClose;
    this.onClose = null;
    this.npc = null;
    callback?.();
  }

  /** main から会話中のキー入力を受け取る */
  handleKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.code === "Escape") {
      this.close();
      return;
    }
    if (this.phase !== "intro") return;
    if (e.code === "Enter" || e.code === "Space" || e.code === "ArrowRight") {
      e.preventDefault();
      this.next();
    } else if (e.code === "ArrowLeft" || e.code === "Backspace") {
      e.preventDefault();
      this.back();
    }
  }

  private next() {
    if (this.phase !== "intro" || !this.npc) return;
    if (this.index < this.npc.lines.length - 1) {
      this.index++;
    } else {
      for (const text of this.npc.lines) {
        this.store.addMessage(this.npc.id, { speaker: "npc", text });
      }
      this.phase = "chat";
      this.render();
      this.callbacks.onIntroFinished(this.npc);
      return;
    }
    this.render();
  }

  private back() {
    if (this.phase !== "intro" || this.index === 0) return;
    this.index--;
    this.render();
  }

  private async send() {
    const npc = this.npc;
    const text = this.inputEl.value.trim();
    if (!npc || this.phase !== "chat" || this.pending.has(npc.id) || !text) return;

    // 面談の残り時間は、送る前の状態で決める（返答を待つあいだに変わらないように）
    const meeting = previewQuestion(this.store, npc.id);
    this.store.addMessage(npc.id, { speaker: "player", text });
    this.inputEl.value = "";
    this.errorMessage = null;
    this.pending.add(npc.id);
    this.render();

    try {
      const reply = await requestNpcReply(npc.id, this.store.getConversation(npc.id), {
        progress: this.callbacks.getProgress(),
        today: formatScenarioDate(this.store.getProjectState().daysUsed),
        meeting,
      });
      const replyIndex = this.store.addMessage(npc.id, {
        speaker: "npc",
        text: reply,
      });
      // 返答があった質問だけ、面談の時間（時間切れなら日程）を使う
      commitQuestion(this.store, npc.id);
      this.callbacks.onExchange(npc, text, reply, replyIndex);
    } catch (err) {
      console.error(err);
      this.store.logEvent({ type: "ai_error", npcId: npc.id });
      // 失敗した発言は履歴から外し、入力欄に戻して再送できるようにする
      this.store.removeLastMessage(npc.id);
      if (this.npc === npc) {
        this.inputEl.value = text;
        this.errorMessage =
          "AIに接続できませんでした。サーバーとAI（Ollama等）が起動しているか確認してください。";
      }
    } finally {
      this.pending.delete(npc.id);
      if (this.npc === npc) this.render();
    }
  }

  /** 上司に進捗を報告・相談する（返答はプログラムが決める） */
  private consult() {
    const npc = this.npc;
    if (!npc?.acceptsConsult || this.phase !== "chat" || this.isWaiting) return;
    this.errorMessage = null;
    this.store.addMessage(npc.id, {
      speaker: "player",
      text: "（進捗を報告し、次に何をすべきか相談した）",
    });
    this.store.addMessage(npc.id, {
      speaker: "npc",
      text: this.callbacks.onConsult(npc),
    });
    this.render();
  }

  private render() {
    const isIntro = this.phase === "intro";
    this.actionsRow.classList.toggle(
      "hidden",
      isIntro || !this.npc?.acceptsConsult,
    );
    this.textEl.classList.toggle("hidden", !isIntro);
    this.backButton.classList.toggle("hidden", !isIntro);
    this.nextButton.classList.toggle("hidden", !isIntro);
    this.logEl.classList.toggle("hidden", isIntro);
    this.inputRow.classList.toggle("hidden", isIntro);

    if (isIntro && this.npc) {
      const total = this.npc.lines.length;
      this.textEl.textContent = this.npc.lines[this.index];
      this.backButton.disabled = this.index === 0;
      this.nextButton.textContent =
        this.index === total - 1 ? "質問する ▶" : "次へ ▶";
      this.hintEl.textContent = `${this.index + 1} / ${total}　Enter・→：次へ　←・Backspace：戻る　Esc：閉じる`;
      return;
    }

    const waiting = this.isWaiting;
    this.renderLog();
    this.renderMeeting();
    this.inputEl.disabled = waiting;
    this.sendButton.disabled = waiting;
    this.consultButton.disabled = waiting;
    this.renderDecideButton();
    this.hintEl.textContent = waiting
      ? `${this.npc?.name ?? ""}が考えています…`
      : "自由に質問できます。Enter：送信　Esc：閉じる　（スクロールで会話を見返せます）";
    // 業務ノートのメモ入力中は、フォーカスを奪わない
    const active = document.activeElement;
    const typingElsewhere =
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement ||
      (active instanceof HTMLInputElement && active !== this.inputEl);
    if (!waiting && !typingElsewhere) this.inputEl.focus();
  }

  /** 上司との会話で、まだ決めていない判断があれば「判断を決める」を出す */
  private renderDecideButton() {
    const label = this.npc?.acceptsConsult ? this.callbacks.getPendingDecisionLabel() : null;
    this.decideButton.classList.toggle("hidden", !label);
    if (label) this.decideButton.textContent = label;
    this.decideButton.disabled = this.isWaiting;
  }

  /** ③ 時間の制約：顧客との面談の残り時間 */
  private renderMeeting() {
    const status =
      this.npc && this.phase === "chat" ? getMeetingStatus(this.store, this.npc.id) : null;
    this.meetingEl.classList.toggle("hidden", !status);
    if (!status) return;
    this.meetingEl.classList.toggle("low", !status.byMail && status.minutesLeft <= MEETING_LOW_MINUTES);
    this.meetingEl.classList.toggle("mail", status.byMail);
    if (status.byMail) {
      const today = formatScenarioDate(this.store.getProjectState().daysUsed);
      this.meetingEl.textContent = `✉ 面談の時間は終わりました。ここからの質問はメールでのやり取りになり、1回ごとに${DAYS_PER_MAIL_QUESTION}日かかります（今日：${today}）`;
    } else if (status.minutesUsed === 0) {
      this.meetingEl.textContent = `⏱ 山本さんとの面談は${status.totalMinutes}分です。質問1回で約${MINUTES_PER_QUESTION}分かかります。聞くことの優先順位を考えましょう`;
    } else {
      this.meetingEl.textContent = `⏱ 面談の残り時間：${status.minutesLeft}分 / ${status.totalMinutes}分（質問1回で約${MINUTES_PER_QUESTION}分）`;
    }
  }

  private renderLog() {
    const npc = this.npc;
    if (!npc) return;
    renderMessages(this.logEl, this.store.getConversation(npc.id), {
      hintFor: (m, i) => getMessageHint(this.store, npc.id, i, m),
      onRecord: (m, i) =>
        this.callbacks.onRecord({ npcId: npc.id, messageIndex: i, text: m.text }),
    });
    if (this.isWaiting) {
      const el = document.createElement("div");
      el.className = "msg msg-npc msg-waiting";
      el.textContent = "…";
      this.logEl.append(el);
    }
    if (this.errorMessage) {
      const el = document.createElement("div");
      el.className = "msg msg-error";
      el.textContent = this.errorMessage;
      this.logEl.append(el);
    }
    if (this.isWaiting || this.errorMessage) {
      this.logEl.scrollTop = this.logEl.scrollHeight;
    }
  }
}
