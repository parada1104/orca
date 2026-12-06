# Live voice: right bot and one shared state

Encargo 10 on `fix/live-voice-target` (from dev `209fcf6c711`). Local commits only, no push, no build, no speaker or microphone audio.

## Specs

- S1. "el modo en vivo debe hablar siempre con el bot y chat desde el que se inició; si ese chat ya no existe (cerrado o reemplazado), usa el Home Chat vigente de ese mismo bot o avisa, pero nunca otro bot. Prueba que falle antes del arreglo y pase después, incluido el caso tras reinicio."
- S2. "La flotante muestra el mismo estado que el chat en cada momento (escuchando, transcribiendo/enviando, el bot pensando, el bot hablando, silenciado, detenido) y el mismo contador, con una sola fuente de verdad para el estado y el tiempo (no relojes separados)."
- S3. "Cubre las transiciones con pruebas (estado emitido por el main/renderer principal → reflejado en la flotante), sin audio por altavoz."
- S4. Robert's report behind S2: the float said «Irma · Listening · 02:38» while the chat's dictation bar said «Escuchando… 0:13» and the composer showed the bot working (spinner, stop button).

## Tasks

- T1 (S1) inline: the live voice button gets its chat as a prop; a replaced chat is followed, a closed one ends with a notice. Commit `ae6c6d6915b`.
- T2 (S2-S4) worker: one source of truth for the live state and counter shared by the float, the chat live bar and the dictation pill. Commit `cf1f9a66711`.

## Log

- L1. Encargo 10 (Robert): «El modo en vivo se engancha al chat de otro bot … Arreglo: el modo en vivo debe hablar siempre con el bot y chat desde el que se inició … Informe en `.git/encargos/10-informe.md` … `LISTO VIVO-BOT`.»
- L2. Adjustment (Robert): «la ventana flotante no refleja el estado real del modo en vivo (decía Listening 02:38 mientras el chat decía Escuchando 0:13 y el composer otro estado). Una sola fuente de verdad para estado y contador, con pruebas. Misma rama e informe.»
- L3. T1 root cause: the button read its session once from the DOM; the composer instance is reused across chats and the memoized actions row skipped renders, so it kept Cody's session after a restart.
- L4. T2 diagnosis (explorer):
  - The float mirrors `useChatVoiceStore` phase + `liveVoiceStartedAt` (session clock).
  - The dictation pill (`DictationIndicator.tsx`, keyed per capture in `DictationController.tsx`) has its own per-capture clock and a label driven by `dictationState`.
  - `NativeChatLiveVoiceBar` has no clock.
  - The agent's working flag lives in `LiveVoiceSessionController` local state (`ownerWorking` via `LiveVoiceOwnerReply.onWorking`), not in the store or the float snapshot.
  - `reply-idle` (1 s grace while `!isWorking`) can drop the phase to `listening` before the host reports working, and nothing moves it back to `thinking`, so the composer says working while every live surface says listening.
- L5. T2 decisions (parent):
  - The store phase plus `liveVoiceStartedAt` is the single source.
  - The working flag moves into the store; its rising edge dispatches a new `working` event (listening → thinking, not while muted). It is edge-only so a barge-in while the agent still works keeps the mic.
  - The session counter is the one counter: the float and the chat live bar format `startedAt` with one shared formatter.
  - The dictation pill is hidden while a live session runs, because the live bar and the float are the live mode's status.
  - S2's «transcribiendo/enviando» becomes a store phase (`sending`): entered when the controller closes a spoken turn, left by `turn-sent` (→ thinking) or by an empty/unsent turn (→ listening). Every surface then derives its label from the store alone.
