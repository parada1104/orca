# Encargo 02 — Aislamiento real del perfil dev y prueba de punta a punta

Spec: `.git/encargos/02-aislamiento-y-e2e.md` (verbatim). Branch `feat/bot-voice-tts`. No push, no PR.

## Specs

S1 «Con un perfil no estándar (`ORCA_DEV_USER_DATA_PATH`), el dev no escribe nada en `~/.orca`.»
S2 «Sigue el mismo principio que upstream ya aplica a los bots en `botsRootFolder` (`src/main/bots/bot-home.ts`: «isolated runs never write into the real setup»).»
S3 «Esto vale al menos para el store del proveedor de voz y para la instalación de los agent-hooks. Si encuentras otros escritores en `~/.orca` que el dev aislado toque al arrancar o al usar voz, aplícales lo mismo.»
S4 «Hazlo en un commit aparte, upstream-friendly, con tests.»
S5 «Mueve el `.enc` que creaste en `~/.orca` al lugar aislado que corresponda (o vuelve a guardar el proveedor desde el dev) y después **borra** `~/.orca/openai-compatible-speech-provider.enc`, que no existía antes. No toques los hooks de `~/.orca/agent-hooks`: de eso me encargo yo con Robert.»
S6 «Verifica con mtimes o `fs_usage` que, tras arrancar el dev aislado y usar voz, nada en `~/.orca` cambie.»
S7 «En el dev aislado, crea un bot de prueba (agente `pi`), mándale un mensaje y comprueba que su respuesta final se lee sola con «Read replies aloud» activo: log `POST /v1/audio/speech 200` del macos-speech-server en el momento de la respuesta. Comprueba también el botón play/stop de un mensaje.»
S8 «Saca capturas del chat con el botón visible.»
S9 «Deja corriendo el dev aislado y el macos-speech-server para que Robert lo pruebe, y escribe en el reporte el comando exacto para relanzar ambos.»
S10 «Mismas restricciones que el encargo 01: sin push ni PR, comentarios en inglés y mínimos, nada de secretos.»

## Tasks

- T1 (S1,S2,S3) Audit of `~/.orca` writers. done (see L3)
- T2 (S1,S2,S3,S4) `sharedOrcaHome()`/`isRealSetupProfile()` in `main/persistence/orca-home.ts`, reused by `botsRootFolder`; credential store and OpenAI speech key store resolve through it; `shouldInstallManagedHooks` skips isolated profiles. done `f59dc12be6f`
- T3 (S5) `.enc` moved to `~/.orca-voice-dev/.orca/`, removed from `~/.orca`; hooks untouched. done (L4)
- T4 (S6) mtime proof: no change under `~/.orca` after an isolated launch that saved the provider and spoke. done (L5)
- T5 (S7,S8) E2E: bot «Prueba Voz» answered, the server logged the speech request, play/stop toggled, screenshots taken. done `3797901fd27`-era captures (L6)
- T6 (S9,S10) Dev + speech server left running; relaunch commands in the report. done (L7)

## Log

L1 (user, verbatim): «Lee y ejecuta de principio a fin .git/encargos/02-aislamiento-y-e2e.md (ruta relativa al repo). Termina con la línea LISTO encargo-02.»
L2 (encargo 02, verbatim): «`~/.orca/openai-compatible-speech-provider.enc` se **creó** a las 01:11:59 (antes no existía). Lo escribió el dev al guardar el proveedor.» «`~/.orca/agent-hooks/{command-code,antigravity}-hook.sh` se reescribieron a las 01:11:11, al arrancar el dev.»

L3 (audit): reachable `~/.orca` writers were the encrypted credential store (`openai-compatible-speech-provider.enc`, `openai-speech-token.enc`), managed agent-hook scripts at startup, and — only when their features are used — google/linear/jira/bitbucket/zcode/minimax stores and bot-tool credentials. `claude-theme-sync.json` and orcad's own root deliberately keep `~/.orca`: every build on the machine must agree on them.
L4 (S5): `~/.orca/openai-compatible-speech-provider.enc` (155 B, created 01:11) moved to `~/.orca-voice-dev/.orca/`; `~/.orca` now lists only `agent-hooks`, `bot-tool-credentials`, `bots`, `composio-*`. `~/.orca/agent-hooks` untouched.
L5 (S6): shallow `find ~/.orca -maxdepth 2 -exec stat -f '%m %N'` before and after a launch that saved the provider and played audio: identical lists (`diff` empty). The provider envelope is the only file in `~/.orca-voice-dev/.orca/`.
L6 (S7,S8): bot «Prueba Voz» created in the isolated profile; with «Read replies aloud» on (`aria-checked` false→true) its reply was read automatically — macos-speech-server logged `POST /audio/speech 200`; the per-message button toggled `aria-pressed` true→false with the label switching to «Stop reading aloud». Captures: `.cache/fixtures/orca-voice-chat-speaking.png`, `orca-voice-chat.png`, `orca-voice-readaloud-on.png`, `orca-voice-bot-create.png`.
L7 (S9): dev runs on renderer 15265 / CDP 9338 with `ORCA_DEV_USER_DATA_PATH=$HOME/.orca-voice-dev`; speech-server on 127.0.0.1:8080.
