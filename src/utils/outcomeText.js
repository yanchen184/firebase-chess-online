const REASONS = {
  Checkmate: '將死',
  Stalemate: '逼和',
  'Insufficient material': '子力不足',
  'Fifty-move rule': '50 步規則',
  'Threefold repetition': '三次重複局面',
  Resignation: '投降',
  Agreement: '協議和棋',
};

/**
 * 伺服器存的終局原因是英文代碼，畫面一律顯示中文；沒對照到的原樣顯示。
 * @param {string|null|undefined} reason
 * @returns {string}
 */
export const outcomeReasonText = (reason) => REASONS[reason] || reason || '';
