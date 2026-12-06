# Live voice floating window and hidden Orca (encargo 07, delivery 2)

Branch `feat/live-voice-session`. Local commits authorized; no push or PR.
Builds on `odd/tasks/live-session-by-bot.md` (delivery 1, `live-voice-session-api.ts`). Read until `## Contract (both workers import it; do not change it without the parent)

- Types/channels/guards: `LiveVoiceFloatState {owner:{sessionId,label}|null, phase, muted, startedAt, micLevel, showFloat}`, `LiveVoiceFloatCommand = 'stop'|'toggleMute'|'interrupt'|'focusOwner'`, `LIVE_VOICE_FLOAT_CHANNELS {publishState, requestState, state, sendCommand, command}`, `admitLiveVoiceFloatState(unknown)`, `isLiveVoiceFloatCommand(unknown)`.
- Preload `window.api.liveVoiceFloat`: main renderer `publishState(state)` (invoke) and `onCommand(cb)`; float `requestState()` (invoke → last state or null), `onState(cb)`, `sendCommand(command)` (invoke).
- Main relay: `publishState` only from the trusted main renderer; `requestState`/`sendCommand` only from the float window; forwards valid commands to the main renderer on `command`. `focusOwner` also reveals the main window (main side) before forwarding.

## Log`.

## Specs

- S1 «Una ventanita con la misma información que se ve cuando Orca escucha (ondas del micrófono, duración, fase, bot dueño) y controles simples: silenciar el micrófono y detener. Puede estar fuera de Orca, en cualquier lugar de la pantalla (siempre encima, movible, recuerda su posición). Debe seguir funcionando con Orca minimizado, tapado por otra app o en otro Space.»
- S2 «Ventana pequeña sin micrófono propio: consume la interfaz serializable `live-voice-session-api.ts` por IPC (estado: bot, fase, silenciado, inicio/duración, nivel del micrófono; órdenes: detener, silenciar, interrumpir). El audio sigue en el renderer principal.»
- S3 «Aparece al iniciar una sesión en vivo (configurable en Ajustes → Voz: mostrar ventana flotante, por defecto sí) y se cierra al detenerla. Clic en el nombre del bot = traer Orca al frente en esa conversación.»
- S4 «Orca oculto: mientras haya sesión en vivo, el medidor publica aunque `document.hidden`, el fin de turno/acuse/barge-in usan un temporizador que no se pausa, arrendamiento de `setBackgroundThrottling(false)` reutilizando `renderer-publication-throttle.ts`, `AudioContext` que se reanuda en `onstatechange`, y comprobar App Nap (si suspende, `powerSaveBlocker('prevent-app-suspension')` durante la sesión).»
- S5 «Respeta el estilo visual de Orca (tokens, modo claro/oscuro).» «Cambios en upstream mínimos y aditivos.»
- S6 «Pruebas que fallen si se revierte (IPC de estado/órdenes, temporizador que no se pausa con la sesión activa, arrendamiento que se suelta al detener).» «`pnpm check:changed --base=dev`.»
- S7 «E2E en el Orca dev aislado: ventana flotante visible con ondas y duración; silenciar y detener desde ella; con Orca minimizado, una frase se cierra, se envía y la respuesta suena.» «Regla de Robert: antes de usar el micrófono o el audio del Mac (clips por el altavoz, Orca dev con voz), detente y pregunta con ask_user; él puede estar usando el audio. Al terminar, deja el volumen en 100 de salida y 17 de entrada.»
- S8 «Commits locales, informe en `.git/encargos/07-informe.md` (capturas de la ventana flotante incluidas) y línea final `LISTO 07`.»

## Tasks

- T0 S8 close delivery 1: commits `10cfb59cc88`, `2f74938445f`; native review approved (`review-f42e01393af3dbf6`); R4 fixed in `971c46fbf46` · done
- Tc S2,S6 shared IPC contract `src/shared/speech/live-voice/live-voice-float-contract.ts` (+ test 3/3: state validation, commands) and preload `window.api.liveVoiceFloat` (`src/preload/api/live-voice/*`, wired in `api-types.ts`/`index.ts`) · inline · done
- T1 S1,S2,S3,S4,S5,S6 worker A: main-process relay (cache + replay state, open/close float by owner+showFloat, main-window throttling lease and `prevent-app-suspension` hold while a session runs, commands from the float only, focusOwner reveals the main window), float BrowserWindow (always on top, all Spaces, movable, remembers position, no mic), float renderer entry and surface · pending
- T2 S3,S4,S6 worker B: main-window renderer side (publish state, apply commands incl. focusOwner tab activation), meter while hidden during a session, non-pausing session timers, AudioContext resume on statechange, Settings → Voice «show floating window» (default on) · pending
- T4 S6 checks + commits: gate 48/48 and 113 tests before the last two commits; `c05d90c09d1`, `6d3af683cf1`, `a6bc9153969`, `a40d3f3b147` · done
- T5 S7 E2E · done: visible launch minimized through IPC (AXMinimized true) — float with waves and duration, mute and stop from it, phrase closed, sent and answered; second pass with `document.hidden` forced because this Electron build never reports `visibleState` hidden on minimize. Evidence `.git/encargos/07-e2e/`
- T6 S8 report `07-informe.md` · written; E2E section pending the audio run

## Log

- L1 (user, verbatim): «Robert autorizó commits locales (sin push ni PR). Lee y ejecuta /Users/robert/proyectos/orca-voice/.git/encargos/07-ui-flotante.md: primero commit de la entrega 1 y revisión nativa, luego la UI flotante. Termina con LISTO 07.»
- L2: native review advisories: R4 fixed; R3-mute-turn-sent and R3-controller-untested kept with reasons in 06-informe.md.
- L3: native review of delivery 2 approved (`review-d704cdfa076cc6eb`, escalated item 2, 3 lenses, 0.62 USD); advisories: float closed by user or crash kept `floatOpen` true (fixed in `a6bc9153969`, RED test first), unhandled open rejection (fixed), full preload in the float (kept, same as the dashboard popout), IPC-teardown test gap (kept: wiring).
- L4: independent verify: S1-S6 met, no blockers, 6 mutations all caught. A3 (controller not pinned to the new interval) accepted.
- L5: gate found and fixed: type assertion in the contract guard, workspace-walk ratchet and React Compiler bailouts in delivery 1 code, unlocalized float strings, an unused catalog key, and the recurring-timer baseline row for the session interval (documented exception).
- L6 (user): «Espera, te aviso» before the audio E2E; nothing audio-related was run.
- L7 (user): visible launch + minimize authorized for the E2E.
- L8: E2E run B (minimized, AXMinimized true): float `Irma · Listening · 00:05` with waves, spoken `Déjame revisar.` then the final reply, message reached Irma, mute and stop from the float worked. Run C (document.hidden forced): float ticked 00:00→00:02, message reached Irma, progress note `Lo estoy mirando.`, stop from the float. macOS/Electron here never reports hidden while minimized. Volume restored to output 100 / input 17; dev and proxy closed.
