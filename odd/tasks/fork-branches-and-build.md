# Encargo 06 — Fork branches and first production build

Spec: `.voice-agent-ref/06-flujo-ramas-y-build.md` (git-ignored, quoted verbatim below). Branches `dev`, `main` (local). No push, no PR.

## Specs

S1 «**Rebase de la pila** de `feat/bot-voice-live` (42 commits sobre `59765bd66de`) sobre el tag **`v1.4.291`**, que ya contiene esa base. Haz el rebase en un worktree nuevo `.worktrees/dev` con la rama **`dev`**. No toques `feat/bot-voice-tts` ni `feat/bot-voice-live`: quedan como respaldo. Si hay conflictos, resuélvelos conservando el comportamiento de ambos lados y anótalos.»
S2 «En `dev`: `pnpm install`, `pnpm check:changed`, los tests de voz, y una prueba rápida en el Orca dev **visible**, lanzado desde `.worktrees/dev` con `ORCA_DEV_USER_DATA_PATH=$HOME/.orca-voice-dev`. Comprueba lectura en voz alta, modo en vivo y selectores. Cierra antes el dev que corre desde `live-mode`, y al final deja visible el de `dev`.»
S3 «**`main` local del fork** = `dev` en este punto. Es una rama local que reemplaza al `main` que hoy espeja upstream: guarda un respaldo de ese `main` como `upstream-main-backup`. **Sin push** a ningún remoto.»
S4 «**Build de producción** desde un worktree `.worktrees/main` con `pnpm build:mac` (versión local `1.4.291-local.<ts>.<sha>`). Entrégame la ruta del `.app` y del manifiesto `.yml` que pide «Elegir un build local» de Orca. **No lo instales:** ese paso lo hace Robert desde su Orca.»
S5 «Documenta en el repo, en un archivo nuevo `docs/fork-workflow.md` y en inglés, cómo se hace la sincronización semanal: comandos de rebase sobre el tag, chequeos, build y dónde queda el manifiesto. La automatización semanal la va a seguir.»
S6 «Restricciones: commits locales, sin push ni PR, nada en `~/.orca`, nada de secretos.»

## Tasks

- T1 (S1) `git worktree add -b dev .worktrees/dev feat/bot-voice-live`; `git rebase --onto v1.4.291 59765bd66de dev`. done
- T2 (S2) install, `check:changed --base=v1.4.291`, voice tests, visible smoke. done `73a0ab616b0` (Esc fix)
- T3 (S5) `docs/fork-workflow.md` + `config/scripts/git/merge-locale-conflicts.mjs`. done (this commit)
- T4 (S3) `upstream-main-backup` = old `main`; `main` = `dev`. pending
- T5 (S4) `pnpm build:mac` in `.worktrees/main`; report `.app` and `latest-mac.yml`. pending

## Log

L1 (user, verbatim): «Nuevo encargo: lee y ejecuta de principio a fin .voice-agent-ref/06-flujo-ramas-y-build.md (en este worktree). Termina con LISTO encargo-06.»
L2 (rebase): `v1.4.291` = `98bb6c116ee`, 350 commits past `59765bd66de`. 42 commits replayed; 5 conflicted:

- 3/42 `feat(native-chat): read bot replies aloud` — `NativeChatAgentControls.tsx` and `NativeChatAssistantMessageRow.tsx`: upstream added Reply (`messageId?`, `NativeChatReplyAction`), the stack added the speak button (`spokenMessageId`, `NativeChatSpeakButton`); both kept, Reply then Speak. `en.json`: 3-way key merge (upstream's removed `agentSwitch.failed` stays removed, `speakReply` added).
- 10/42, 26/42, 37/42 — `es.json` only, 3-way key merge.
- 19/42 `feat(native-chat): show live mode and read aloud in the composer` — `NativeChatComposerActions.tsx`: upstream's `saveReason` and the stack's `voiceControls` both kept.
  `git range-diff`: 37 commits identical, the 5 above adapted; same 89 files (+5856/−64 vs +5855/−63 before). `feat/bot-voice-tts` and `feat/bot-voice-live` untouched.
  L3 (checks): `pnpm install` ok; `pnpm check:changed --base=v1.4.291` 46/46; the 20 test files the stack adds or changes: 132 tests green.
  L4 (smoke, visible dev from `.worktrees/dev`, `~/.orca-voice-dev`; the `live-mode` dev was closed first): STT models `parakeet-v2, v3, redux, ultra`; TTS voices `F1…F5, M1…M5`; readback STT `parakeet-ultra`, TTS `supertonic3`/`F2`; a reply's «Read this reply aloud» played after 568 ms and offered Stop; «Start live mode» showed Listening and «Leave live mode» ended it in 4 ms.
  L5 (defect found, pre-existing since encargo 04): Esc did not leave live mode. Dictation's app key listener (`use-dictation-controls.ts`, registered `first`) swallows a plain Esc while dictation records and only cancels the capture, so the live hook's window listener never ran; that file is identical in `59765bd66de` and `v1.4.291`, so the rebase did not cause it. Fixed in `73a0ab616b0`: the live hook registers through the same router with `first: true` while live mode is on, so Esc only leaves the mode. Re-run: Esc → bar gone in 4 ms, mic closed (no Stop dictation button). Proved by running it (repo rule); no unit test.
  L6 (tooling): the locale 3-way merge used during the rebase is now `config/scripts/git/merge-locale-conflicts.mjs` with a 2-case test (additions/removals from both sides, conflicting values stop); the test was written after the script had already resolved the 4 real conflicts, so no RED was observed.
