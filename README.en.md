# STARBREAKER

**[繁體中文](README.md) | [English](README.en.md)**

**JadeFall series (玉降系列)** — STARBREAKER is one entry in the JadeFall series (series name first, game name after: `JadeFall 系列 — 破軍 STARBREAKER`). Shared canon, core monsters/elements, art bible and pixel-fx live at series level, not in this repo.

Live site files for https://starbreaker.dawnstudio.app/ — this repo is the deploy source.

**Pipeline (since 2026-11-30, G1):** Cloudflare Pages is git-connected to this repo; every push to `main` auto-deploys. To ship a new build: export the artifact, write the files into the local dist mirror, then push with

    ~/workspace/venvs/deploy/bin/python ~/workspace/game-sites/gh-push-dist.py starbreaker <dist-dir> "<message>"

Do NOT direct-upload this project (pages-deploy-dir.py is rejected on git-connected projects).
Baseline commit = byte-identical snapshot of the live site on 2026-11-30.

**Themes (canon conv-742):** dark opens first; the settings switch to a cream light theme, kept in `dawn-theme` through the shared [@dawn-studio/theme](https://dawnstudio.app/lib/dawn-theme/v1/dawn-theme.js). The scene, the HUD and the play controls are dark in both. Test: `node tests/theme.test.mjs`.

**Tests** (`cd tests && npm ci && npm test`): `screen-first.mjs` (遊戲畫面第一法), `gameplay.mjs` (printed = computed), `focus-lock.mjs` (GAME FOCUS LOCK + difficulty doctrine: lock toggle via the shared `dawnstudio.app/lib/dawn-focus-lock/v1`, no card or banner over the field mid-round, 尋常 / 修羅 / 地獄 numbers). `icon-law.mjs` (GAME ICON LAW, conv-1771: start card and combat paint glyph + number only at 320x640 in all four languages, header <= 90px, battlefield >= 70%, words stay as accessible names and in the ? panel; glyphs come from the shared `dawnstudio.app/lib/dawn-glyph/v1`, and the words come back if that lib is down). `buttons.mjs` (T36: every game button wears `.btn`, the one button source in `index.html`, and shows a fill or border at 320px; after a defeat the retry button is on the card and tappable at 320x568 and 320x640). `series-label.test.mjs` (series name ruling, Hector 2026-11-30: title, og/twitter title, manifest name/description and both READMEs put the series name first; checks repo files only, no `--url`). Each takes `--url https://starbreaker.dawnstudio.app/` to check the live site.

**Save exemption:** runs carry no currency and no collection into each other, so there is no progress save; only settings, best records and the owned pack (`starbreaker-pack`, three looks, no stats) are kept. `tests/pack.mjs` pins it: a finished run that stores anything else fails.

**First lesson:** a player with no record learns move and break at the start of wave 1, and stepping away the first time fangs flash, through the shared [dawn-teach](https://dawnstudio.app/lib/dawn-teach/v1/dawn-teach.js). At most `TEACH_MAX` beasts stand at once while a step shows, the number the bar prints. Test: `tests/first-lesson.mjs`.
