/**
 * URL に ?debug を付けたときだけ有効にする、開発・実験の確認用の機能
 * （画面に見せない状態の表示、フェーズの移動など）。学生には案内しない。
 */
export const DEBUG_MODE =
  typeof location !== "undefined" && new URLSearchParams(location.search).has("debug");
