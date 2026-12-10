# 西洋棋缺漏清單

依 `screen-inventory.md` 整理。P1＝影響正確操作或結果，P2＝資訊不足，P3＝規則細節或體驗。

| # | 優先 | 缺漏 | FIDE 條 | 證據 |
|---|------|------|---------|------|
| 1 | P1 | 投降沒有確認，誤按直接輸棋 | 5.1.2 | `src/pages/Game.js:47`、`:213` 直接呼叫 `resignGame` |
| 2 | P1 | 被將軍只有王格變紅，沒有「將軍」文字；狀態卡不提示需應將 | 3.9 | `src/components/ChessBoard.js:226`、`:242`；`src/pages/Game.js:167-170` 只有回合文字 |
| 3 | P1 | 提和被拒絕只寫進聊天，手機聊天預設收起，提和方看不到結果 | 9.1 | `src/components/GameChat.js:75`；`src/pages/Game.js:145-148` |
| 4 | P1 | 連線中斷時畫面無任何狀態，也不知道對手是否在線 | — | `src/api.js:147-151`、`:180` 只排程重連，不回報狀態 |
| 5 | P2 | 白子是外框造型，放在淺格上對比低，難以辨識 | — | `current/desk-2-playing.png`（a2、c2、b1、h1）、`current/phone-2-playing.png` |
| 6 | P2 | 升變視窗不能取消，選錯格只能硬選一種 | 3.7.5 | `src/components/ChessBoard.js:78-80`、`:177-200` 無取消 |
| 7 | P2 | 輪到誰只靠狀態卡文字，棋盤與玩家卡缺醒目的「輪到你」提示 | 1.2 | `src/pages/Game.js:167-170`；`current/desk-2-playing.png` |
| 8 | P2 | 沒有被吃子列表與子力差 | 3.1 | `src/components/ChessBoard.js` 無對應元件 |
| 9 | P2 | 等待對手畫面沒有「複製邀請網址」按鈕 | — | `src/pages/Game.js:176-177` 只有文字 |
| 10 | P3 | 三次重複、五十步自動判和；FIDE 為玩家主張（自動判和是五次重複、七十五步） | 9.2、9.3、9.6 | `src/utils/chess/rules/draw.js:66`、`:157`；`server/src/rules.js:155` |
| 11 | P3 | 沒有棋鐘，無超時判負 | 6 | `server/src/rules.js` 對局資料無時間欄位 |
| 12 | P3 | 王車易位、吃過路兵沒有專屬提示，只是一般可走點 | 3.8.2、3.7.4 | `src/components/ChessBoard.js:219-241` |
