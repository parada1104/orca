# Encargo 01 — Voz de salida (TTS) para los bots

Spec: `.git/encargos/01-tts-bots.md` (verbatim). Branch `feat/bot-voice-tts`. No push, no PR.

## Specs

S1 «Botón por mensaje del bot para escucharlo (play/stop).»
S2 «Interruptor «leer respuestas en voz alta» que lee automáticamente cada respuesta final nueva del bot.»
S3 «Que lea texto hablable (sin bloques de código, tablas ni markdown crudo).»
S4 «Proveedor configurable en Ajustes → Voice: endpoint compatible con OpenAI `POST /v1/audio/speech` (base URL, modelo, voz), reutilizando lo que ya exista para el proveedor OpenAI-compatible si encaja.»
S5 «Valor de prueba local: macos-speech-server en `http://127.0.0.1:8080`, voz `F2` (español).»
S6 «Tests y typecheck del repo en verde para lo tocado.»
S7 «Trabaja en una rama `feat/bot-voice-tts`. Commits locales por unidad están bien; sin push ni PR hasta que Robert lo autorice.» Perfil aislado `ORCA_DEV_USER_DATA_PATH=$HOME/.orca-voice-dev`; nunca `~/.orca/`. Comentarios de código en inglés y mínimos.

## Tasks

- T1 (S4) Main speech client + IPC. done `2580b2f351f`
- T2 (S3) `speakableText()` + unit test. done `cda3f24bf9b`
- T3 (S4) Provider `voice` field flow: store schema, resolved input, summary, dialog input, Voice pane section. done `2580b2f351f` + `009e2904690`
- T4 (S1,S2) Native chat speak button + read-aloud toggle. done `009e2904690`
- T5 (S6) `pnpm check:changed` 42/42. done
- T6 (S5) Real proof: isolated-profile dev, endpoint 200 + playback, screenshots. done `3797901fd27` (fixture)

## Log

L1 (user, verbatim): «Lee el encargo completo en .git/encargos/01-tts-bots.md (ruta relativa al repo) y ejecútalo de principio a fin. Termina con la línea LISTO encargo-01.»
L2 (evidence, T6): dev run with `ORCA_DEV_USER_DATA_PATH=$HOME/.orca-voice-dev ORCA_BACKGROUND_LAUNCH=1 pnpm dev` → renderer 15265, CDP 9338, `out/dev-instance.json` profile custom. `~/.orca` mtime unchanged (Nov 29). Provider saved through the real IPC (`voice: F2`), `speech:synthesize` returned `audio/wav` 422 996 bytes, `new Audio(blob)` reported `playing: true`, `duration: 4.795`. macos-speech-server logged `POST /v1/audio/speech 200`.
L3 (slice boundary): 5 commits, 728 authored lines. Slice 1 (speech client + IPC, 363 lines) and slice 2 (native chat + settings, 315 lines) are the review boundaries for an upstream PR.
