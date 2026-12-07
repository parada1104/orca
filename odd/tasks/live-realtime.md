# Live mode in real time

Encargo 11 on `feat/live-realtime` (from `main` = `dev`, same commit). Source: `.git/encargos/11-realtime.md`.
Local commits only, no push, no acoustic E2E on the Mac (unit tests and fixtures only). Prior context: `live-mode-v2.md`, `live-voice-mode.md`, `live-voice-target.md`.

## Specs

- S1: "**S1 (hablar mientras escribe).** En modo en vivo, la primera oración completa de la respuesta se sintetiza y suena en cuanto existe en el texto que llega en streaming, sin esperar a que la respuesta termine. Sigue oración por oración con lo que llega. Reglas: si la respuesta trae `<!-- spoken: … -->`, se dice solo ese bloque y no se dice nada anterior a él; tope hablado de ~450 caracteres (el actual `SPOKEN_REPLY_LIMIT`), y al alcanzarlo con la respuesta aún creciendo se dice la frase de cierre («el resto en pantalla») y se deja de hablar; una interrupción descarta la cola; si el texto cambia mientras se habla (el agente reescribe su mensaje en la misma fila) se descarta la cola y no se repite lo ya dicho; nunca se habla una respuesta que ya estaba en pantalla cuando el modo empezó (la regla ya existe, se mantiene)."
- S2: "**S2 (interrumpir corrige).** Con una interrupción confirmada: se corta el audio, se descarta el resto de esa respuesta y el turno vuelve a escuchar. Lo que Robert dijo mientras el bot hablaba no se pierde: se aprovecha el audio que el monitor de barge-in ya venía capturando (pre-roll desde el inicio de la locución confirmada) y se transcribe junto con lo que diga después, como **un solo turno**. Ese turno se envía con intención «interrumpir y enviar» (steer) cuando el turno que estaba hablando sigue corriendo; si ya no corre, se envía como mensaje normal. Nunca dos turnos en vuelo por dos caminos distintos."
- S3: "**S3 (fin de turno que aguanta pausas).** Silencio de fin de turno por defecto **1200 ms** y opciones en Ajustes → Voz: 500, 800, 1200, 1600, 2000. Además, si la transcripción final queda **abierta** (termina en conector o sin cerrar frase; lista es/en: «y, e, pero, porque, que, o, u, o sea, es que, aunque, este, bueno, entonces, también, si, cuando» / «and, but, because, so, or, if, although, then, like, when»), no se envía en el acto: se reabre el micrófono hasta **2 s** y, si Robert sigue hablando, se concatena al mismo turno y se envía cuando cierra (o al agotarse el plazo, con lo que haya). Sin conector, el envío es inmediato como hoy."
- S4: "**S4 (medición).** El ledger de latencia suma una marca `reply_first_text` (cuándo empezó a llegar el texto de la respuesta después del envío) para poder ver la ganancia frente a `first_audio`. Nada nuevo en la UI normal."
- S5: "**S5.** Ajustes, textos e i18n (es/en) coherentes con lo que existe; guía de estilo de Orca para cualquier pieza visual."
- S6 (restrictions): "No E2E acústico (micrófono o altavoces del Mac) sin que Cody lo autorice [...] Commits locales por unidad (sin push), comentarios de código en inglés y cortos, diff amigable con upstream. `pnpm check:changed --base=main` en verde antes de cerrar."

## Tasks

- T1 (S3, S5): end-of-turn default 1200 ms with 500–2000 options, open-transcript grace — inline — commit: 3844a23f7f7
- T2 (S4): `reply_first_text` latency mark — inline — commit: 3cd59941daf
- T3 (S1): speak the streaming reply sentence by sentence — worker (context backstop) — commit: pending
- T4 (S2): barge-in stops the reply, keeps the pre-roll, sends one steer-or-normal turn — worker (context backstop) — commit: pending
- T5 (S6): `pnpm check:changed --base=main`, closing log — inline — commit: pending

## Log

- L1: Robert (verbatim): «hoy estamos turno a turno y si bien puedo interrumpirlo seguimos muy turno a turno si yo termino de hablar porque me callé 1s jajaja tengo que esperar a que le de la matraca; debemos mejorar un poco en realtime». Parent request: «Lee y ejecuta de principio a fin /Users/robert/proyectos/orca-voice/.git/encargos/11-realtime.md (worktree actual, rama feat/live-realtime). Respeta sus restricciones: nada de prueba acústica en el Mac; commits locales por unidad sin push; check:changed en verde; registra el encargo en odd/tasks/live-realtime.md. Termina con LISTO encargo-11.»
- L2: Given diagnosis (encargo, not repeated): (a) speech waits for the row to be `settled`; (b) `liveVoiceSessionCommands.interrupt` cuts audio but not the agent turn, and the audio heard before confirmation is dropped; (c) end of turn is pure silence, 800 ms by default.
- L3 (T1): «abierta» = the final ends on one of the listed connectors (accent-sensitive, so «sí» closes and «si» opens; trailing STT punctuation ignored) or on `, ; : —`. A text with no closing punctuation and no connector is sent at once, as today. The held words carry into the reopened run's turn; only new words can hold the turn again; noise after a hold sends the held words; a muted mic never holds. Hold expiry (2 s with no speech since the mic reopened) cancels the empty run and sends the held words. Default 1200 ms comes from `DEFAULT_LIVE_VOICE_END_OF_TURN_MS`, not the unused `createTurnEnder` default. RED: the new pure tests, the settings tests (800 default, no 2000) and the turns tests. The barge-in effect moved to `use-live-voice-barge-in.ts` unchanged, so the controller stays under the 400-line lint.
- L4 (T2): `reply_first_text` is recorded once per sent turn, from the same send mark as `first_audio`, on the first `agentWroteAt` change after it. Settings → Voz lists every stage, so it appears there by its raw name like the others; nothing in the chat UI. RED: controller test (no stage).
- L5 (decision, open item 1): «the turn that was speaking is still running» = `useChatVoiceStore.liveVoiceWorking`, the same flag the acknowledgement reads (`LiveVoiceOwnerReply` → host `working` flag with derived fallback).
- L6 (routing): the parent context passed the 150k backstop after T2, so T3 (S1) and T4 (S2) went to two background workers with disjoint edit surfaces; the parent commits each.
