# STARBREAKER

**[繁體中文](README.md) | [English](README.en.md)**

**JadeFall series（玉降系列）** — STARBREAKER 是 JadeFall 系列其中一作（系列名在前，遊戲名在後：`JadeFall 系列 — 破軍 STARBREAKER`）。共用的 canon、核心怪物／元素、art bible 及 pixel-fx 都在系列層面，不在此 repo。

https://starbreaker.dawnstudio.app/ 的 live 網站檔案 — 此 repo 就是 deploy source。

**Pipeline（自 2026-11-30 起，G1）：** Cloudflare Pages 已用 git 連接此 repo；每次 push 到 `main` 都會自動 deploy。要推出新 build：export artifact，將檔案寫入本機 dist mirror，然後用以下指令 push

    ~/workspace/venvs/deploy/bin/python ~/workspace/game-sites/gh-push-dist.py starbreaker <dist-dir> "<message>"

切勿對此項目使用 direct upload（git-connected 項目會拒絕 pages-deploy-dir.py）。
Baseline commit = 2026-11-30 live 網站的 byte-identical snapshot。

**主題（canon conv-742）：** 首次開啟為 dark，設定內可切換 cream light theme，選擇存於 `dawn-theme`（共用 [@dawn-studio/theme](https://dawnstudio.app/lib/dawn-theme/v1/dawn-theme.js)）。場景、HUD 及操作鍵在兩個 theme 皆為 dark。測試：`node tests/theme.test.mjs`。

**測試**（`cd tests && npm ci && npm test`）：`screen-first.mjs`（遊戲畫面第一法）、`gameplay.mjs`（顯示的數值 = 計算的數值）、`focus-lock.mjs`（GAME FOCUS LOCK + 難度原則：lock 開關使用共用的 `dawnstudio.app/lib/dawn-focus-lock/v1`，回合進行中不會有卡片或 banner 遮住戰場，並檢查尋常 / 修羅 / 地獄的數值）。`icon-law.mjs`（GAME ICON LAW，conv-1771：在 320x640 及全部四種語言下，開始卡及戰鬥畫面只顯示 glyph + 數字，header <= 90px，戰場 >= 70%，文字保留為 accessible name 並放在 ? 面板；glyph 來自共用的 `dawnstudio.app/lib/dawn-glyph/v1`，該 lib 失效時文字會重新出現）。`buttons.mjs`（T36：遊戲內每個按鈕都用 `.btn`，即 `index.html` 內唯一的按鈕來源，並在 320px 下顯示填色或邊框；戰敗後，重試按鈕在卡片上，並可在 320x568 及 320x640 點按）。`series-label.test.mjs`（系列總名定案，Hector 2026-11-30：title、og/twitter title、manifest name/description 及兩份 README 都是系列名在前；只檢查 repo 檔案，不接受 `--url`）。每個測試都接受 `--url https://starbreaker.dawnstudio.app/`，用來檢查 live 網站。

**存檔豁免：** 本作為 run 制，局與局之間不帶任何貨幣或收藏，故不設進度存檔；只存設定、最佳戰績及禮包擁有權（`starbreaker-pack`，三件純外觀）。`tests/pack.mjs` 守住：一局完結後如多存任何東西即 FAIL。

**首課：** 未有紀錄的玩家，第一波開頭學移動與破，首次見獸亮牙才學避開，經共用 [dawn-teach](https://dawnstudio.app/lib/dawn-teach/v1/dawn-teach.js) 提示。提示顯示期間場上最多 `TEACH_MAX` 隻獸，與提示條所印數字相同。測試：`tests/first-lesson.mjs`。
