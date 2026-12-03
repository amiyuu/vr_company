import type { StoredMessage } from "../state/gameStore";

export interface MessageListOptions {
  speakerNames?: { npc: string; player: string };
  /** NPCの発言に付けるヒント（null なら表示しない） */
  hintFor?: (message: StoredMessage, index: number) => string | null;
  /** 指定するとNPCの発言に「📌 記録」ボタンを付ける */
  onRecord?: (message: StoredMessage, index: number) => void;
}

/**
 * 会話履歴を吹き出し形式で描画する（会話ウィンドウ・業務ノート共通）。
 * 発言数が増えたときだけ最下部へスクロールし、見返し中のスクロール位置は保つ。
 */
export function renderMessages(
  container: HTMLElement,
  messages: readonly StoredMessage[],
  options: MessageListOptions = {},
) {
  const previousCount = Number(container.dataset.count ?? -1);
  const previousScroll = container.scrollTop;

  container.replaceChildren(
    ...messages.map((m, index) => {
      const el = document.createElement("div");
      el.className = `msg msg-${m.speaker}`;

      if (options.speakerNames) {
        const name = document.createElement("div");
        name.className = "msg-speaker";
        name.textContent = options.speakerNames[m.speaker];
        el.append(name);
      }

      el.append(m.text);

      if (m.speaker === "npc" && (options.hintFor || options.onRecord)) {
        const footer = document.createElement("div");
        footer.className = "msg-footer";
        const hint = options.hintFor?.(m, index);
        if (hint) {
          const hintEl = document.createElement("span");
          hintEl.className = "msg-hint";
          hintEl.textContent = hint;
          footer.append(hintEl);
        }
        if (options.onRecord) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "msg-record";
          button.textContent = "📌 記録";
          button.addEventListener("mousedown", (e) => e.preventDefault());
          button.addEventListener("click", () => options.onRecord!(m, index));
          footer.append(button);
        }
        el.append(footer);
      }
      return el;
    }),
  );

  container.dataset.count = String(messages.length);
  container.scrollTop =
    messages.length !== previousCount ? container.scrollHeight : previousScroll;
}
