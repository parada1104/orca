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

- T1 (S4) Main: `POST /audio/speech` client + main-process TTS module (settings read, speakable text, provider call) + IPC channel. commit
- T2 (S3) Speakable-text extraction helper + its unit test. commit
- T3 (S4) Settings → Voice: TTS provider section (base URL, model, voice, save/test) reusing the STT OpenAI-compatible storage pattern. commit
- T4 (S1,S2) Native chat: per-message play/stop button on bot messages + "read replies aloud" toggle persisted in renderer settings. commit
- T5 (S6) `pnpm check:changed` green for touched paths. commit
- T6 (S5) Real proof: dev with isolated profile, probe endpoint, screenshot/fixture. report

## Log

L1 (user, verbatim): «Lee el encargo completo en .git/encargos/01-tts-bots.md (ruta relativa al repo) y ejecútalo de principio a fin. Termina con la línea LISTO encargo-01.»
