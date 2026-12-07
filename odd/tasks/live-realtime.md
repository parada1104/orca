# Live mode in real time

Encargo 11 on `feat/live-realtime` (from `main` = `dev`, same commit). Source: `.git/encargos/11-realtime.md`.
Local commits only, no push, no acoustic E2E on the Mac (unit tests and fixtures only). Prior context: `live-mode-v2.md`, `live-voice-mode.md`, `live-voice-target.md`.

## Specs

- S1: "**S1 (hablar mientras escribe).** En modo en vivo, la primera oración completa de la respuesta se sintetiza y suena en cuanto existe en el texto que llega en streaming, sin esperar a que la respuesta termine. Sigue oración por oración con lo que llega. Reglas: si la respuesta trae `<!-- spoken: … -->`, se dice solo ese bloque y no se dice nada anterior a él; tope hablado de ~450 caracteres (el actual `SPOKEN_REPLY_LIMIT`), y al alcanzarlo con la respuesta aún creciendo se dice la frase de cierre («el resto en pantalla») y se deja de hablar; una interrupción descarta la cola; si el texto cambia mientras se habla (el agente reescribe su mensaje en la misma fila) se descarta la cola y no se repite lo ya dicho; nunca se habla una respuesta que ya estaba en pantalla cuando el modo empezó (la regla ya existe, se mantiene)."
- S2: "**S2 (interrumpir corrige).** Con una interrupción confirmada: se corta el audio, se descarta el resto de esa respuesta y el turno vuelve a escuchar. Lo que Robert dijo mientras el bot hablaba no se pierde: se aprovecha el audio que el monitor de barge-in ya venía capturando (pre-roll desde el inicio de la locución confirmada) y se transcribe junto con lo que diga después, como **un solo turno**. Ese turno se envía con intención «interrumpir y enviar» (steer) cuando el turno que estaba hablando sigue corriendo; si ya no corre, se envía como mensaje normal. Nunca dos turnos en vuelo por dos caminos distintos."
- S3: "**S3 (fin de turno que aguanta pausas).** Silencio de fin de turno por defecto **1200 ms** y opciones en Ajustes → Voz: 500, 800, 1200, 1600, 2000. Además, si la transcripción final queda **abierta** (termina en conector o sin cerrar frase; lista es/en: «y, e, pero, porque, que, o, u, o sea, es que, aunque, este, bueno, entonces, también, si, cuando» / «and, but, because, so, or, if, although, then, like, when»), no se envía en el acto: se reabre el micrófono hasta **2 s** y, si Robert sigue hablando, se concatena al mismo turno y se envía cuando cierra (o al agotarse el plazo, con lo que haya). Sin conector, el envío es inmediato como hoy."
- S4: "**S4 (medición).** El ledger de latencia suma una marca `reply_first_text` (cuándo empezó a llegar el texto de la respuesta después del envío) para poder ver la ganancia frente a `first_audio`. Nada nuevo en la UI normal."
- S5: "**S5.** Ajustes, textos e i18n (es/en) coherentes con lo que existe; guía de estilo de Orca para cualquier pieza visual."
- S6: "**S6 (tiempo de gracia para seguir hablando, agregado por Robert).** Al cerrar un turno por silencio, el micrófono se reabre de inmediato y el **envío espera**: (a) que la transcripción del primer tramo esté lista y (b) que se cumpla un **tiempo de gracia** configurable en Ajustes → Voz, con opciones **Desactivado, 1 s, 1,5 s, 2,5 s y 4 s** (por defecto **1,5 s**). Si Robert vuelve a hablar dentro de la gracia, ese audio se transcribe y se **concatena al mismo turno**, y la gracia se reinicia con cada tramo nuevo; el turno se envía cuando pasa la gracia sin voz y todas las transcripciones están. La espera **no se suma a la del STT**: corre en paralelo con la transcripción del tramo anterior. El envío nunca parte el turno en dos mensajes por hablar en dos tramos. Con la gracia Desactivada, el comportamiento es el de hoy (envío en cuanto hay transcripción). La detección de frase abierta de S3 se mantiene y puede alargar la espera hasta 2 s más."
- S7 (restrictions): "No E2E acústico (micrófono o altavoces del Mac) sin que Cody lo autorice [...] Commits locales por unidad (sin push), comentarios de código en inglés y cortos, diff amigable con upstream. `pnpm check:changed --base=main` en verde antes de cerrar."

## Tasks

- T1 (S3, S5): end-of-turn default 1200 ms with 500–2000 options, open-transcript grace — inline — commit: 3844a23f7f7
- T2 (S4): `reply_first_text` latency mark — inline — commit: 3cd59941daf
- T3 (S1): speak the streaming reply sentence by sentence — worker (context backstop) — commit: 9d37d330a56
- T4 (S2): barge-in stops the reply, keeps the pre-roll, sends one steer-or-normal turn — worker (context backstop) — commits: 9db2951f7de, 4eb9f0c87b7 (test fixes)
- T6 (S6, S3, S5): configurable grace (Off, 1 s, 1.5 s, 2.5 s, 4 s; default 1.5 s): the mic stays open after end-of-turn silence, sending waits for the grace and the transcripts in parallel, segments join one turn; S3's open-phrase hold extends it up to 2 s — worker — commit: 6fae2290243
- T4 runs after T6 (both reshape the controller's turn flow); T3 runs in parallel with T6.
- T5 (S7): `pnpm check:changed --base=main`, closing log — inline — commits: 4eb9f0c87b7 (check fixes), this log

## Log

- L1: Robert (verbatim): «hoy estamos turno a turno y si bien puedo interrumpirlo seguimos muy turno a turno si yo termino de hablar porque me callé 1s jajaja tengo que esperar a que le de la matraca; debemos mejorar un poco en realtime». Parent request: «Lee y ejecuta de principio a fin /Users/robert/proyectos/orca-voice/.git/encargos/11-realtime.md (worktree actual, rama feat/live-realtime). Respeta sus restricciones: nada de prueba acústica en el Mac; commits locales por unidad sin push; check:changed en verde; registra el encargo en odd/tasks/live-realtime.md. Termina con LISTO encargo-11.»
- L2: Given diagnosis (encargo, not repeated): (a) speech waits for the row to be `settled`; (b) `liveVoiceSessionCommands.interrupt` cuts audio but not the agent turn, and the audio heard before confirmation is dropped; (c) end of turn is pure silence, 800 ms by default.
- L3 (T1): «abierta» = the final ends on one of the listed connectors (accent-sensitive, so «sí» closes and «si» opens; trailing STT punctuation ignored) or on `, ; : —`. A text with no closing punctuation and no connector is sent at once, as today. The held words carry into the reopened run's turn; only new words can hold the turn again; noise after a hold sends the held words; a muted mic never holds. Hold expiry (2 s with no speech since the mic reopened) cancels the empty run and sends the held words. Default 1200 ms comes from `DEFAULT_LIVE_VOICE_END_OF_TURN_MS`, not the unused `createTurnEnder` default. RED: the new pure tests, the settings tests (800 default, no 2000) and the turns tests. The barge-in effect moved to `use-live-voice-barge-in.ts` unchanged, so the controller stays under the 400-line lint.
- L4 (T2): `reply_first_text` is recorded once per sent turn, from the same send mark as `first_audio`, on the first `agentWroteAt` change after it. Settings → Voz lists every stage, so it appears there by its raw name like the others; nothing in the chat UI. RED: controller test (no stage).
- L5 (decision, open item 1): «the turn that was speaking is still running» = `useChatVoiceStore.liveVoiceWorking`, the same flag the acknowledgement reads (`LiveVoiceOwnerReply` → host `working` flag with derived fallback).
- L6 (routing): the parent context passed the 150k backstop after T2, so T3 (S1) and T4 (S2) went to two background workers with disjoint edit surfaces; the parent commits each.
- L7: Robert added S6 mid-work (verbatim): «quiza demos un tiempo de gracia para que pueda mandar mas de una transcripción se entiende? quiza como una opción toggeable». Parent: «Reléelo, haz una pasada explícita de replanificación de las tareas que falten y sigue hasta LISTO encargo-11 en el mismo turno.»
- L8 (replan): done T1, T2. Remaining: T3 (S1, reply side: owner reply, spoken-reply, speakable, spoken block, sentence queue) is disjoint from the turn flow and runs now. New T6 (S6) owns the controller's end-of-turn path, the turn buffer and the settings; S3's hold (T1) becomes the "+ up to 2 s" extension when the grace is on and stays as it is when the grace is Off. T4 (S2) also edits the controller, the turn buffer and the dictation start, so it runs after T6 on top of its flow. T5 closes.
- L9 (T4 map, explorer): the live send already carries the «interrumpir y enviar» intent. `sendMessageToAgent` calls `sendStructuredAgentSessionMessage` with no `delivery`. The host admission sets `deliveryMode: 'steer'` unless `delivery === 'queue-if-active'` (`structured-agent-session-send-admission.ts:155`), so a live turn sent while the agent works is a steer. For queue-steering agents (`steerInterrupts`), the host cancels the running turn and sends the message (`acp-steer-cancel.ts`). The composer queues only because it passes `queue-if-active`.
- L10 (decision, S2 send path): keep that single path. The barge-in never cancels the agent turn on its own. The user's next turn goes through the same `turns.send`, as a steer while working and as a normal message otherwise. One path, never two turns in flight.
- L11 (decision, open item 2, pre-roll): the barge-in monitor keeps a `createPrerollRing` (until now unused) of its own frames. On confirm it snapshots the frames from the confirmed onset, before `interrupt()` stops the monitor. The frames are handed only to the next live turn's dictation start (`dispatchDictationControl('start', { sink, preroll })`). `DictationController` feeds them after `startDictation` and before `flushBufferedAudio`, and keeps them for a retry. Unused frames are dropped when the session ends. The monitor still never feeds the host by itself, so there is no second dictation route.
- L12 (T3 evidence, worker + parent): a pure planner (`live-voice-reply-stream.ts`) plus an appendable sentence queue. `LiveVoiceOwnerReply` feeds the whole text so far on each change to `speakLiveReply`. Rules:
  - A sentence counts as complete once more text follows it, so «3.5» is not split.
  - The spoken block is said alone, even while still unclosed.
  - At the 450-character cap, the closing phrase is said once.
  - A rewrite drops the queue and skips what was already said.
  - Any `stopSpeaking()` ends that message for good, which is the S2 contract.
  - Live speed stays 1, as the old live path never applied it.
  - A test caught a real bug: «Yes. Yes.» lost its second sentence to dedupe. The dedupe now applies only after a rewrite.
  - The parent fixed one more thing: the stream marked `loadingMessageId` on the first text, which made `first_audio` equal to `reply_first_text`. It is now marked when the first sentence is queued.
  - Known limits: a preamble written before a spoken block can be spoken before the block appears, since the block cannot be predicted. A new reply row cuts audio still playing from the previous row. 176 tests green.
- L13 (T6 evidence, worker): shape A. The grace is silence added to the end of turn (`endOfTurnMs + graceMs`) inside one dictation run, and the phase stays `listening`. Shape B would close the run and open a second one at once. It was rejected: `DictationController` holds one session, delivery and capture, and `use-dictation-speech-events` drops events from any other session, so B needs concurrent dictation sessions in code every dictation path uses. With the on-device recognizer, each phrase is decoded live while the grace runs (`stt-transcribe-cpp-recognizer.ts`, `decode(live=true)`). At stop, a single-phrase turn reuses that decode, so the wait does not add STT time. A multi-phrase turn re-decodes the joined audio at stop, the same cost as today but after the grace. Grace Off (0) is exactly the previous flow, S3 hold included; the old controller tests run with grace Off and the new ones with it on. Choices: Off, 1 s, 1.5 s, 2.5 s, 4 s; default 1.5 s. Labels go through `Intl.NumberFormat`, so es shows «1,5 s». 227 voice tests green, `tc:web` 0.
- L14 (T4 evidence, worker): the barge-in monitor pushes each frame into a 1300 ms `createPrerollRing` (13 frames, bounded) before the VAD, and sets the onset only on `speech_start`. Before this, any VAD event moved it, so `interrupt_stop` could be measured from a `speech_end`. On confirm the monitor snapshots `ring.since(onset - 150 ms)` (the VAD fires on the second voiced frame) into a one-shot slot (`live-voice-preroll.ts`) and then calls `interrupt()`. The next `turns.openTurn()` takes the slot and passes it through `dispatchDictationControl('start', { sink, preroll })`. `DictationController` puts the pre-roll first in the kept recording, so a retry hears it, and feeds it after `startDictation` resolves and before `flushBufferedAudio`. The engine is ready then: `stt-session-start.ts` awaits `engine.ready` before the IPC resolves, and `feedAudio` drops only a missing or stopping session. The slot is cleared on session begin and end, and when any other dictation leaves `idle` while a snapshot waits. The seeded turn credits the pre-roll as speech for the end-of-turn clock, so it is never dropped as noise. The send is unchanged (`sendMessageToAgent`, no `delivery`), and a test pins it with the agent working and with it idle. Voice and dictation suites: 244 tests green.
- L15 (T5): the first `pnpm check:changed --base=main` failed 3 of 42 checks:
  - Three `as never` fixtures, now with a SAFETY disable comment.
  - A real-time sleep in `spoken-reply-stream.test.ts` (flaky ratchet).
  - The same file's rewrite test failing under bun. `settle()` waited only for `playingMessageId` to be null, but after a rewrite the reply is still loading, not playing, so `settle()` resolved before «Delta three.» was synthesized. It now waits for the reply's own end: marked spoken, with nothing loading or playing.

  Fixed in `4eb9f0c87b7`, then 42/42 passed.

- L16 (native review, RDD on): assess on the committed range 5b234f7a01c..HEAD (T4 plus the test fixes), escalated as item 3 because ordinary dictation shares the dictation start path. Lenses: risk, resilience, reliability (3 model runs, Pi host relay). Approved and acknowledged; authority burned; lineage `review-c0b366e4b9a55b61`. Advisories, not blocking:
  - R3-onset-reset: a `speech_end` followed by a new `speech_start` before confirm moves the onset, so the earlier voiced audio is left out of the pre-roll. No test covers this. The confirm requires one unbroken run, so the dropped part is speech that came before a gap.
  - R3-ring-never-cleared: the ring takes every frame. It is bounded at 13 frames (1300 ms), so memory stays flat.
- L17 (T5 closing): `pnpm check:changed --base=main` was rerun in the foreground (timeout 900) on HEAD `2d67742e061`: 36 changed files since `main` (`53e692e41e`), 42/42 checks passed in 114.8 s. No acoustic E2E: no app launch, no mic or speakers on the Mac (S7). Robert does the listening test. Commits are local only, no push.
- L18 (known limits, reported to the parent):
  - S6 is met as shape A, not literally. The grace does not reopen the mic: it is silence added to the end of turn inside the same dictation run. A literal reopen needs concurrent dictation sessions in code every dictation path shares, which is too risky without an acoustic test. A single-phrase turn adds no STT wait because its live decode is reused. A multi-phrase turn re-decodes at stop, after the grace (same cost as before, but not hidden by the grace).
  - With the defaults (1200 ms end of turn + 1.5 s grace) a turn is sent after about 2.7 s of silence. Lower the grace in Settings → Voz if that feels long.
  - S1: a preamble written before a `<!-- spoken: -->` block can be spoken before the block appears, since it cannot be predicted while streaming. A new reply row cuts audio still playing from the previous row. A sentence cut by a rewrite counts as said.
  - S2: a pause between two voiced runs before the barge-in confirms leaves the earlier run out of the pre-roll (advisory R3-onset-reset). How well the STT joins pre-roll and live audio was not tested acoustically. The «steer when the agent works, normal message when idle» behavior comes from the host admission (L9). The idle branch of the host was not traced.
  - A second `.encargo` follow-up could add a test for R3-onset-reset.
- L19 (independent verifier, `Risk: item 3`, on `4eb9f0c87b7`): 244 tests and 31 of its own probes pass, and `tc:web` is 0. Item 3: no regression path in ordinary dictation. A start without options carries no sink and no pre-roll, and a live pre-roll never leaks into a later start or into `toggle`. An empty pre-roll makes no feed, the kept-recording retry is unchanged, the foreign-dictation clear only hits other dictations, and `begin`/`end` clear the slot.

  Verdicts:

  | S#  | Verdict | Reason                                                        |
  | --- | ------- | ------------------------------------------------------------- |
  | S1  | partial | The preamble before a late spoken block is already said (L18) |
  | S2  | pass    | One send path, with no `delivery`                             |
  | S3  | pass    |                                                               |
  | S4  | pass    |                                                               |
  | S5  | pass    | No visual check                                               |
  | S6  | partial | Two gaps, below                                               |
  | S7  | pass    | The parent's `check:changed` run, L17                         |

  S6 gaps: (1) the mic is never closed and reopened; (2) with several stretches the STT re-decode is added after the grace, against «la espera no se suma a la del STT». A single stretch on the on-device recognizer overlaps; other STT engines were not verified.

  New S2 risk (acoustic, untested): audio between the interrupt confirm and the new dictation's mic start is captured by nobody, so a few hundred ms of what follows may be lost. The monitor records with AGC off and dictation with AGC on, so the pre-roll's loudness may differ from the rest of the turn.

  Its «T4 commit pending» note predates `2d67742e061`, which recorded T4's commits. Follow-ups:
  - an S6 shape B with concurrent dictation sessions;
  - closing the confirm-to-capture gap, for example by keeping the monitor ring until the new run starts and feeding it;
  - a test for R3-onset-reset;
  - the verifier's probe cases (dictation start without options, pre-roll leak, 15 open/closed phrases) as regression tests, if Robert wants them committed.

## Encargo 12

Source: `.git/encargos/12-gracia-1s-y-build.md`. Parent: «Robert aprobó: gracia por defecto en 1 s, merge a main y build de producción; la instalación la hace él, así que no corras install-fork.sh ni abras la app. Termina con LISTO encargo-12 y dime versión, ruta de latest-mac.yml y si el build salió limpio.»

- E12-S1: «El valor por defecto del tiempo de gracia pasa a **1000 ms** (`DEFAULT_LIVE_VOICE_GRACE_MS`). Las opciones de Ajustes → Voz no cambian (Desactivado, 1, 1,5, 2,5, 4 s). [...] Con eso el silencio por defecto antes de enviar queda en 2,2 s (1,2 s + 1 s).» Commit `1955ccd6e11`. RED: the settings test, expecting 1000, failed at 1500. No UI copy states the default, so none changed. The `speech-types` comment now reads «Absent = 1000».
- E12-S2: the voice suites (shared live-voice + native-chat voice) passed 193/193, and `pnpm check:changed --base=main` passed 42/42 (36 files since `53e692e41e`). Native assess: medium, review not due (under budget).
- E12-S3–S6: merge to `main` in `.worktrees/main`, production build, no install, local commits only. Results below.
- E12-S3: `main` (`.worktrees/main`, was `53e692e41e7`) fast-forwarded to `feat/live-realtime` at `0a81bb8439e`, since `main` was the branch's direct ancestor. That brings 13 commits: the encargo 11 work, E12-S1 and the log. After the merge, `main` is clean and contains every encargo 11 commit plus `1955ccd6e11`.
- E12-S4: production build from `.worktrees/main` at `0a81bb8439e`: `pnpm install:release`, then `pnpm -C mobile install --frozen-lockfile`, then `pnpm build:mac`. Exit 0 after 21 min 38 s. The log (`/tmp/e12-build.log`) has no errors; its «error» matches are asset file names. Results:
  - Version: `1.4.291-local.1796621845779.0a81bb8439e2`.
  - Manifest: `/Users/robert/proyectos/orca-voice/.worktrees/main/dist/latest-mac.yml`.
  - App: `/Users/robert/proyectos/orca-voice/.worktrees/main/dist/mac-arm64/Orca.app`; x64 is in `dist/mac/Orca.app`.
  - Zips for both architectures and the DMGs are in `dist/`.
  - Signing: no official certificate. `build:mac` signed with the local «Apple Development» identity, as on earlier local builds, and skipped notarization (`notarize: false`).
  - Packaging checks: `verify-packaged-daemon-entry` OK, `macos-terminal-host` OK.
- E12-S5: nothing was installed. `docs/install-fork.sh` was not run, the app was not opened, and `/Applications/Orca.app` and `~/.orca` were not touched. Robert installs from Orca: Cmd+Option → Check for Updates → Choose a Local Orca Build → `dist/latest-mac.yml`.
- E12-S6: local commits only, on `feat/live-realtime` and on `main`, with no push. This log entry is committed after the build, so `main`'s HEAD is one doc-only commit ahead of the built sha `0a81bb8439e2`.
