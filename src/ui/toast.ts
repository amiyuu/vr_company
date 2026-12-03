/** 画面右上に短い通知を表示する */
export function showToast(message: string, durationMs = 4000) {
  let container = document.getElementById("toasts");
  if (!container) {
    container = document.createElement("div");
    container.id = "toasts";
    document.body.append(container);
  }
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  container.append(el);
  setTimeout(() => el.remove(), durationMs);
}
