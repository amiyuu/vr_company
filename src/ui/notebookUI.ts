import type { NpcDefinition } from "../data/npcs";
import { downloadLogExport } from "../state/exportLog";
import type { InfoItem } from "../data/infoItems";
import { DIFFICULTIES } from "../data/difficulty";
import type { GameStore, NoteRecord } from "../state/gameStore";
import { getMessageHint } from "../game/hints";
import { renderMessages } from "./messageList";
import type { RecordForm } from "./recordForm";

type Tab = "records" | "history" | "memo";

/**
 * 業務ノート。自分で記録した情報・NPCごとの会話履歴・自分のメモを確認できる。
 */
export class NotebookUI {
  private readonly root: HTMLElement;
  private readonly tabButtons: HTMLButtonElement[];
  private readonly panels: HTMLElement[];
  private readonly recordsSummary: HTMLElement;
  private readonly recordsList: HTMLElement;
  private readonly historyNpcs: HTMLElement;
  private readonly historyLog: HTMLElement;
  private readonly memoEl: HTMLTextAreaElement;
  private readonly memoStatus: HTMLElement;
  private readonly hintToggle: HTMLInputElement;
  private readonly difficultyLabel: HTMLElement;

  private tab: Tab = "records";
  private selectedNpcId: string;
  private onClose: (() => void) | null = null;
  private memoTimer: number | undefined;

  private readonly store: GameStore;
  private readonly npcs: NpcDefinition[];
  private readonly infoItems: InfoItem[];
  private readonly recordForm: RecordForm;

  constructor(
    store: GameStore,
    npcs: NpcDefinition[],
    infoItems: InfoItem[],
    recordForm: RecordForm,
  ) {
    this.store = store;
    this.npcs = npcs;
    this.infoItems = infoItems;
    this.recordForm = recordForm;
    this.root = document.getElementById("notebook")!;
    const q = <T extends HTMLElement>(sel: string) =>
      this.root.querySelector<T>(sel)!;
    this.tabButtons = [...this.root.querySelectorAll<HTMLButtonElement>("[data-tab]")];
    this.panels = [...this.root.querySelectorAll<HTMLElement>("[data-panel]")];
    this.recordsSummary = q(".records-summary");
    this.recordsList = q(".records-list");
    this.historyNpcs = q(".history-npcs");
    this.historyLog = q(".history-log");
    this.memoEl = q<HTMLTextAreaElement>(".memo-text");
    this.memoStatus = q(".memo-status");
    this.hintToggle = q<HTMLInputElement>(".hint-toggle");
    this.difficultyLabel = q(".difficulty-label");
    this.selectedNpcId = npcs[0]?.id ?? "";

    for (const button of this.tabButtons) {
      button.addEventListener("click", () => this.showTab(button.dataset.tab as Tab));
    }
    q(".notebook-close").addEventListener("click", () => this.close());
    q(".notebook-reset").addEventListener("click", () => this.confirmReset());
    q(".notebook-export").addEventListener("click", () => {
      this.flushMemo();
      downloadLogExport(this.store);
    });
    q(".records-add").addEventListener("click", () => this.recordForm.open());
    this.hintToggle.addEventListener("change", () =>
      this.store.setHintsEnabled(this.hintToggle.checked),
    );

    this.memoEl.value = store.getMemo();
    this.memoEl.addEventListener("input", () => {
      window.clearTimeout(this.memoTimer);
      this.memoStatus.textContent = "入力中…";
      this.memoTimer = window.setTimeout(() => {
        this.store.setMemo(this.memoEl.value);
        this.memoStatus.textContent = "保存しました";
      }, 400);
    });

    store.subscribe(() => {
      if (this.isOpen) this.render();
    });
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  /** @param npcId 会話履歴タブで最初に選択するNPC */
  open(onClose: () => void, npcId?: string) {
    this.onClose = onClose;
    if (!this.isOpen) this.store.logEvent({ type: "notebook_open" });
    if (npcId) this.selectNpc(npcId);
    this.root.classList.remove("hidden");
    document.body.classList.add("notebook-open");
    this.render();
  }

  close() {
    if (!this.isOpen) return;
    this.flushMemo();
    this.store.logEvent({ type: "notebook_close" });
    this.root.classList.add("hidden");
    document.body.classList.remove("notebook-open");
    const active = document.activeElement;
    if (active instanceof HTMLElement && this.root.contains(active)) active.blur();
    const callback = this.onClose;
    this.onClose = null;
    callback?.();
  }

  private flushMemo() {
    if (this.memoTimer === undefined) return;
    window.clearTimeout(this.memoTimer);
    this.memoTimer = undefined;
    this.store.setMemo(this.memoEl.value);
    this.memoStatus.textContent = "保存しました";
  }

  private showTab(tab: Tab) {
    this.tab = tab;
    this.render();
    if (tab === "memo") this.memoEl.focus();
  }

  private selectNpc(npcId: string) {
    if (npcId === this.selectedNpcId) return;
    this.selectedNpcId = npcId;
    delete this.historyLog.dataset.count;
  }

  private confirmReset() {
    if (
      !window.confirm(
        "会話履歴・記録・メモをすべて削除して、最初からやり直しますか？\n（難易度などの設定と、提出用の行動ログは残ります。行動ログには「2回目の挑戦」として続けて記録されます）",
      )
    ) {
      return;
    }
    this.store.reset();
    window.location.reload();
  }

  private render() {
    for (const button of this.tabButtons) {
      button.classList.toggle("active", button.dataset.tab === this.tab);
    }
    for (const panel of this.panels) {
      panel.classList.toggle("hidden", panel.dataset.panel !== this.tab);
    }
    const settings = this.store.getSettings();
    this.hintToggle.checked = settings.hintsEnabled;
    this.difficultyLabel.textContent = `難易度：${DIFFICULTIES[settings.difficulty].label}`;

    if (this.tab === "records") this.renderRecords();
    if (this.tab === "history") this.renderHistory();
  }

  // --- 記録タブ ---

  private renderRecords() {
    const checklist = DIFFICULTIES[this.store.getSettings().difficulty].checklist;
    const records = this.store.getRecords();
    const covered = this.store.getCoveredItemIds(checklist !== "full");
    const total = this.infoItems.length;
    const coveredCount = this.infoItems.filter((item) => covered.has(item.id)).length;

    this.recordsSummary.textContent =
      checklist === "full"
        ? `記録した項目 ${coveredCount} / ${total}`
        : checklist === "count"
          ? `重要な情報 ${coveredCount} / ${total} 件を記録済み（記録 ${records.length} 件）`
          : `記録 ${records.length} 件`;

    const groups: HTMLElement[] = [];
    if (checklist === "full") {
      for (const item of this.infoItems) {
        const itemRecords = records.filter((r) => r.itemId === item.id);
        groups.push(
          this.createGroup(
            `${covered.has(item.id) ? "✅" : "⬜"} ${item.label}`,
            itemRecords,
            "未確認",
          ),
        );
      }
      const others = records.filter((r) => !r.itemId);
      for (const [heading, list] of groupByHeading(others)) {
        groups.push(this.createGroup(`📝 ${heading}`, list));
      }
    } else {
      for (const [heading, list] of groupByHeading(records)) {
        groups.push(this.createGroup(heading, list));
      }
      if (records.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent =
          "まだ記録がありません。会話の「📌 記録」から、大事だと思った情報を記録しましょう。";
        groups.push(empty);
      }
    }
    this.recordsList.replaceChildren(...groups);
  }

  private createGroup(
    title: string,
    records: NoteRecord[],
    emptyText?: string,
  ): HTMLElement {
    const group = document.createElement("div");
    group.className = records.length > 0 ? "record-group done" : "record-group";

    const titleEl = document.createElement("div");
    titleEl.className = "record-group-title";
    titleEl.textContent = title;
    group.append(titleEl);

    if (records.length === 0 && emptyText) {
      const empty = document.createElement("div");
      empty.className = "record-entry empty";
      empty.textContent = emptyText;
      group.append(empty);
    }

    for (const record of records) {
      const entry = document.createElement("div");
      entry.className = "record-entry";

      const text = document.createElement("div");
      text.className = "record-text";
      text.textContent = record.summary;

      const meta = document.createElement("div");
      meta.className = "record-meta";
      meta.textContent = record.source
        ? `— ${this.npcName(record.source.npcId)}より`
        : "— 自分で記録";

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "record-delete";
      remove.title = "この記録を削除";
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        if (window.confirm("この記録を削除しますか？")) {
          this.store.removeRecord(record.id);
        }
      });

      entry.append(text, meta, remove);
      group.append(entry);
    }
    return group;
  }

  // --- 会話履歴タブ ---

  private renderHistory() {
    this.historyNpcs.replaceChildren(
      ...this.npcs.map((npc) => {
        const button = document.createElement("button");
        button.type = "button";
        const count = this.store
          .getConversation(npc.id)
          .filter((m) => m.speaker === "player").length;
        button.textContent = count > 0 ? `${npc.name}（${count}）` : npc.name;
        button.title = npc.role;
        button.classList.toggle("active", npc.id === this.selectedNpcId);
        button.addEventListener("click", () => {
          this.selectNpc(npc.id);
          this.renderHistory();
        });
        return button;
      }),
    );

    const npc = this.npcs.find((n) => n.id === this.selectedNpcId);
    const messages = npc ? this.store.getConversation(npc.id) : [];
    if (!npc || messages.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "まだ会話していません。";
      this.historyLog.replaceChildren(empty);
      delete this.historyLog.dataset.count;
      return;
    }
    renderMessages(this.historyLog, messages, {
      speakerNames: { npc: npc.name, player: "あなた" },
      hintFor: (m, i) => getMessageHint(this.store, npc.id, i, m),
      onRecord: (m, i) =>
        this.recordForm.open({ npcId: npc.id, messageIndex: i, text: m.text }),
    });
  }

  private npcName(npcId: string): string {
    return this.npcs.find((n) => n.id === npcId)?.name ?? npcId;
  }
}

/** 見出しごとにまとめる（同じ見出しの記録は追記して並べる） */
function groupByHeading(records: readonly NoteRecord[]): Map<string, NoteRecord[]> {
  const groups = new Map<string, NoteRecord[]>();
  for (const record of records) {
    const list = groups.get(record.heading) ?? [];
    list.push(record);
    groups.set(record.heading, list);
  }
  return groups;
}
