import { DIFFICULTIES } from "../data/difficulty";
import type { InfoItem } from "../data/infoItems";
import type { NpcDefinition } from "../data/npcs";
import type { GameStore, NoteRecord } from "../state/gameStore";
import { showToast } from "./toast";

export interface RecordSource {
  npcId: string;
  messageIndex: number;
  text: string;
}

/**
 * 情報を自分で記録するフォーム。
 * - かんたん：項目を選んで要約を書く
 * - ふつう／むずかしい：見出しと要約を自分で書く
 */
export class RecordForm {
  private readonly root: HTMLElement;
  private readonly sourceEl: HTMLElement;
  private readonly itemRow: HTMLElement;
  private readonly itemSelect: HTMLSelectElement;
  private readonly headingRow: HTMLElement;
  private readonly headingInput: HTMLInputElement;
  private readonly headingList: HTMLDataListElement;
  private readonly summaryEl: HTMLTextAreaElement;
  private readonly errorEl: HTMLElement;

  private readonly store: GameStore;
  private readonly npcs: NpcDefinition[];
  private readonly infoItems: InfoItem[];
  private source: RecordSource | null = null;
  /** 記録を保存したとき（重要情報の判定に利用） */
  onSaved: ((record: NoteRecord) => void) | null = null;

  constructor(store: GameStore, npcs: NpcDefinition[], infoItems: InfoItem[]) {
    this.store = store;
    this.npcs = npcs;
    this.infoItems = infoItems;
    this.root = document.getElementById("record-form")!;
    const q = <T extends HTMLElement>(sel: string) =>
      this.root.querySelector<T>(sel)!;
    this.sourceEl = q(".record-source");
    this.itemRow = q(".record-item-row");
    this.itemSelect = q<HTMLSelectElement>(".record-item");
    this.headingRow = q(".record-heading-row");
    this.headingInput = q<HTMLInputElement>(".record-heading");
    this.headingList = q<HTMLDataListElement>("#record-heading-list");
    this.summaryEl = q<HTMLTextAreaElement>(".record-summary");
    this.errorEl = q(".record-error");

    q(".record-cancel").addEventListener("click", () => this.close());
    q(".record-save").addEventListener("click", () => this.save());
    this.root.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        this.save();
      }
    });
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  /** @param source 発言から記録する場合の記録元。省略すると自由に記録 */
  open(source?: RecordSource) {
    this.source = source ?? null;
    const mode = DIFFICULTIES[this.store.getSettings().difficulty].recordMode;

    if (source) {
      const name = this.npcs.find((n) => n.id === source.npcId)?.name ?? "";
      this.sourceEl.textContent = `${name}「${source.text}」`;
      this.sourceEl.classList.remove("hidden");
    } else {
      this.sourceEl.classList.add("hidden");
    }

    this.itemRow.classList.toggle("hidden", mode !== "item");
    this.headingRow.classList.toggle("hidden", mode !== "free");

    this.itemSelect.replaceChildren(
      new Option("項目を選んでください", ""),
      ...this.infoItems.map((item) => new Option(item.label, item.id)),
    );
    // これまでに使った見出しを候補として出す（表記ゆれを防ぐ）
    const headings = [...new Set(this.store.getRecords().map((r) => r.heading))];
    this.headingList.replaceChildren(...headings.map((h) => new Option(h)));

    this.headingInput.value = "";
    this.summaryEl.value = source?.text ?? "";
    this.errorEl.textContent = "";
    this.root.classList.remove("hidden");

    if (mode === "item") this.itemSelect.focus();
    else this.headingInput.focus();
  }

  close() {
    this.root.classList.add("hidden");
    const active = document.activeElement;
    if (active instanceof HTMLElement && this.root.contains(active)) active.blur();
    this.source = null;
  }

  private save() {
    const mode = DIFFICULTIES[this.store.getSettings().difficulty].recordMode;
    const summary = this.summaryEl.value.trim();
    let heading = this.headingInput.value.trim();
    let itemId: string | undefined;

    if (mode === "item") {
      itemId = this.itemSelect.value || undefined;
      heading = this.infoItems.find((item) => item.id === itemId)?.label ?? "";
      if (!itemId) return this.showError("項目を選んでください");
    } else if (!heading) {
      return this.showError("見出しを入力してください");
    }
    if (!summary) return this.showError("内容を入力してください");

    const record = this.store.addRecord({
      heading,
      summary,
      itemId,
      source: this.source
        ? { npcId: this.source.npcId, messageIndex: this.source.messageIndex }
        : undefined,
    });
    showToast(`📌 「${heading}」に記録しました`);
    this.close();
    this.onSaved?.(record);
  }

  private showError(message: string) {
    this.errorEl.textContent = message;
  }
}
