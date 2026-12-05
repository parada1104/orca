# Encargo 04 + 04b — Tres controles de voz, modo en vivo y ampliación estilo ChatGPT Live

Specs: `.git/encargos/04-modo-en-vivo.md` and `.git/encargos/04b-ampliacion-en-vivo.md` (verbatim). Branch `feat/bot-voice-live`. No push, no PR.
Reference sources (read-only, git-ignored): `.voice-agent-ref/` (`ui/*.js`, `docs/measurement.md`, `odd-tasks/e1-*.md`).

## Specs

S1 «**Dictado**: ya existe (botón de micrófono del compositor). Se mantiene.»
S2 «**Modo en vivo** (nuevo): una conversación manos libres con el bot. Escucha, detecta que terminaste de hablar, envía el mensaje, el bot responde en voz (usando el bloque `spoken` y el respaldo que ya existen) y vuelve a escuchar. Se sale con un botón o con la tecla Esc.» «estado visible (escuchando / pensando / hablando), silenciar el micrófono y terminar.»
S3 «**Leer respuestas en voz alta**: hoy existe como ajuste global y como botón por mensaje. Agrega también un botón en el compositor para activarlo o desactivarlo en el chat.»
S4 «en Ajustes → Voz, un interruptor por cada opción nueva (modo en vivo, leer en voz alta). Los botones nuevos solo aparecen en el compositor cuando su opción está habilitada.»
S5 «Reutiliza la captura, el VAD y el STT que ya tiene el dictado … en vez de crear otra ruta de audio. El TTS es el de los encargos anteriores.»
S6 «Mientras el bot habla, el micrófono no debe transcribir su propia voz.» (04b) la interrupción (barge-in) pasa a ser parte del alcance.
S7 «Tests unitarios de la máquina de estados del modo en vivo y de la visibilidad de los botones según la configuración; `pnpm check:changed` en verde; un fixture del compositor con los tres botones.»
S8 «Sigue la guía de estilo de Orca (`docs/STYLEGUIDE.md`, `docs/styleguide/native-chat.md`) y los textos con i18n.»
S9 «La prueba E2E con el Orca dev la haces **cuando yo te avise** … el reporte puede cerrar sin E2E, dejando claro que falta.»
S10 «Commits locales por unidad en `feat/bot-voice-live`; sin push ni PR. Comentarios en inglés y mínimos.» «Diff upstream-friendly.»
S11 (04b) «**Interrumpir hablando encima (barge-in):** `ui/barge.js` … Si hablas mientras el bot habla, se corta el audio y se descarta la cola.»
S12 (04b) «**Filtro de voz contra ruidos:** `ui/voicing.js` (E1.23: energía, banda 300–3400 Hz, flatness, periodicidad), para que golpes o teclas no disparen turnos ni interrupciones.»
S13 (04b) «**Pre-roll** (`ui/preroll.js`), para no cortar la primera sílaba, y **detección de fin de turno** (`ui/endpoint.js`, `ui/vad.js` con sus umbrales documentados).»
S14 (04b) «**Cola de TTS por oraciones** (`ui/speechqueue.js`, E1.20): empezar a hablar con la primera oración en vez de esperar todo el audio.»
S15 (04b) «**Política de dispositivo** (`ui/devicepolicy.js`).»
S16 (04b) «**Medición** (`docs/measurement.md`, E1.7): latencias por etapa … con p50/p90 y fallas. Puede ser un registro de diagnóstico o una vista de depuración, sin ensuciar la interfaz normal.»
S17 (04b) «**Proveedor de TTS:** … Dale una sección propia en Ajustes → Voz, con el mismo patrón visual y de guardado que el de STT: URL base, modelo, voz, velocidad si el endpoint la acepta y un botón «Probar voz».»
S18 (04b) «**Prueba de micrófono:** … Extiéndela con **calibración**: medir el ruido de fondo y ajustar la sensibilidad del VAD y del filtro de voz, guardándola por dispositivo.»
S19 (04b) «Configuración del modo en vivo …: habilitar el modo en vivo, silencio de fin de turno, sensibilidad o calibración, interrumpir hablando (sí/no), voz y velocidad, y leer respuestas en voz alta.»
S20 (04b) «Estado visible … con un indicador que reaccione al nivel de voz, al estilo del orbe de ChatGPT … monocromo y discreto.» «La transcripción de lo que dices y lo que responde el bot queda en el chat.»

## Tasks

- T1 (S2,S7) Pure live-mode state machine + control visibility. done `9d29d095573`
- T2 (S11-S16) Ported signal modules from voice-agent, adapted to TS, with tests. done `9afc263137d`
- T3 (S4,S19) Settings → Voz live-mode section. done `72b65f69619`
- T4 (S17) Settings → Voz spoken-replies provider section with Test voice, on the saved sealed provider. done `72b65f69619`
- T5 (S18) Calibration measured through the dictation capture, sensitivity stored per microphone. done `72b65f69619`
- T6 (S2,S5,S6,S11-S14,S20) Live-mode store, hook, orb bar, barge-in monitor, sentence TTS queue, latency ledger. done `93c2ab98abe`
- T7 (S1,S3,S4,S8,S20) Composer buttons gated by settings, chat read-aloud toggle, fixture with the three buttons. done `6324df497b1`
- T8 (S16,S19) Measurements surface in the live-mode section (p50/p90 per stage, failures, reset). done `72b65f69619`
- T9 (S7,S9) `pnpm check:changed` 44/44 green in every slice; fixtures shot.
- T10 (04c R1) Spoken replies keep their own sealed provider record (`openai-compatible-tts-provider.enc`) and its own dialog, with the shared record only as fallback. done `30a27e2cef3`
- T11 (04c R2,R7,R8) one suffix per URL, capped block and capped provider input, byte-sniffed format, narrower table/tag stripping. done `30a27e2cef3`
- T12 (04c R5,R6) a failed automatic read marks nothing, retries once and says so; a progress note never cuts a reply. done `30a27e2cef3`
- T13 (04c R3,R4) reading the last reply on open is an option that is off by default; a chat that is not on screen never speaks. done `30a27e2cef3`
- T14 (04c, CLI) dev CLI built: `out/cli/index.js` (1190 B); the global `orca-dev` symlink needs sudo, so it was left out.
- T15 (silence) end of turn and the 15 s idle stop read the renderer meter, not the local recognizer; leaving the mode silences and closes the mic. done `4c785cb51d6`, `f4a0e4b`
- T16 (E2E) live run against the dev: see L11-L14 and L18-L24.
- T17 (ack, Robert) acknowledgement before tools: one short localized phrase (3 rotating, es/en) after 1.8 s of a silent sent turn, 1.5/2 s or off in Settings → Voz; never after the bot spoke, one per turn, the turn stays with the agent. done `1df1866e464`, `78eb0e13426`, `91112861f4f`
- T18 (fixes found by the E2E) idle clock ignores noise blips (`0c7125ad9fc`); live mode never reads a reply already on screen (`71ff160dff6`); sensitivity sets the speech threshold (`6d8d198d3a4`); draft and visibility read the way the input exposes them (`02260140f97`).

## Log

L1 (user, verbatim): «Lee y ejecuta de principio a fin el encargo en /Users/robert/proyectos/orca-voice/.git/encargos/04-modo-en-vivo.md. Termina con LISTO encargo-04.»
L2 (user, verbatim): «Continúa el encargo 04 donde quedaste hasta LISTO encargo-04 (si ya lo escribiste, responde solo OK).»
L3 (user, verbatim): «Robert amplió el alcance del encargo 04. Lee /Users/robert/proyectos/orca-voice/.git/encargos/04b-ampliacion-en-vivo.md, replanifica el encargo 04 completo con eso incluido y ejecútalo hasta LISTO encargo-04.» → tasks T3-T9 above.
L4 (user, verbatim): «Para no pedir permiso archivo por archivo: copié las referencias de voice-agent dentro de tu worktree, en .voice-agent-ref/ … Lee de ahí.»
L5 (decision): `gentle-ai-explore` reported unavailable; the map was read inline.
L6 (decision, S6): the mic stops for the whole spoken reply, so the bot never hears itself; barge-in runs a second capture instance on the same worklet (no host feed) with the voice gate and the monitor VAD.
L7 (checks): `pnpm test src/shared/speech/live-voice` → 64 tests in 11 files green; `pnpm tc:web` clean; `pnpm check:changed` 44/44 checks passed (89.1 s) after `pnpm run sync:localization-catalog`; `pnpm fixtures:shot` rendered `VoiceControls` (allOff shows only dictation, allOn shows the three buttons) and `VoiceLiveModeSettings` (off/on).
L8 (delegation): both `gentle-ai-worker` attempts and the `gentle-ai-explore` attempt reported unavailable, so every task ran inline.
L9 (pending, S9): the E2E against the Orca dev waits for Robert to free it; nothing in the dev profile or `~/.orca` was touched.
L11 (E2E, 04): dev launched from the worktree, visible, `ORCA_DEV_USER_DATA_PATH=~/.orca-voice-dev`; bot Irma kept. Enabled Dictado, Read replies aloud and Live voice mode in Ajustes → Voz; separate records saved: STT `whisper-large-v3` at `http://127.0.0.1:8080` and spoken replies `kokoro`/`F1` — the risk Irma reported (one model for both) is gone and visible in the pane (`Provider http://127.0.0.1:8080 · kokoro · F1`).
L12 (E2E, end of turn): the question was synthesized with the speech server and played through the speakers. Bar transitions: `Listening` at t+8 ms, `Thinking…` at t+3439 ms, and the words were sent (a user row appeared, the agent started working). The 800 ms rule fired on a pause inside the sentence, which is the configured behaviour and shows the turn really ends on silence.
L13 (E2E, barge-in): while the bar read `Speaking`, the interrupt clip was played; the reply was cut and the bar returned to `Listening` (`after barge: Listening`). The measurements view records `interrupt_stop p50 492 ms`.
L14 (E2E, measurements): `stt_final p50 0 ms · p90 7492 ms`, `first_audio p50 5690 ms · p90 9613 ms`, `interrupt_stop p50 492 ms`; `capture_start` and `first_visible` were never exercised. `stt_final`'s 0 ms sample is the mark being taken at the same tick as the stop — a known imprecision.
L15 (E2E, 15 s idle stop): verified that live mode closes the mic without any speech (bar disappears, no `Stop dictation` button), with output muted so the reply could not be heard. The exact 15 000 ms boundary is pinned by `live-voice-turn-watch.test.ts` (14 000 → null, 15 000 → idle_stop); in the room the stop came later than 15 s because each noise blip restarts the silence clock, which is what the rule measures.
L16 (defect seen once, not reproducible): after a burst of HMR edits the workspace pane hit a React boundary in `NativeChatLiveVoiceMount` (`useStore` over a null store). A fresh load is clean (`live bars after reload: 0`, no dialog) and no later run reproduced it; it is dev HMR fallout of the zustand module being replaced mid-session, not a fresh-load path. Reported, not hidden.
L17 (ferretería del E2E): the acoustic run needs a real room; the microphone test reported «Muy bajo» until the input volume was raised, so the capture was real but quiet. Input volume was restored to its original 17 after the run.
L10 (slice boundary): the branch is one feature slice of ~4200 authored lines because 04 and 04b were merged into one assignment; the reviewable units are the four commits T2, T3/T4/T5/T8, T7 and T6.

L18 (user, verbatim): «si el turno empieza a usar herramientas y en unos 1,5 a 2 s no se ha dicho nada, se dice un acuse corto, localizado y variado (pocas frases que roten, configurable o desactivable en Ajustes → Voz), y no se repite si el bot ya habló. Inclúyelo en el E2E con tiempos.»
L19 (user, verbatim): «el modo en vivo se detiene y cierra el micrófono tras 15 s de silencio sin habla (configurable en Ajustes → Voz, por defecto 15 s; aparte del fin de turno de 800 ms). Verifícalo en el E2E con evidencia de tiempos.»
L20 (E2E, idle stop): `Listening` t+9 ms → mic closed t+14 994 ms; a second run 15 018 ms after the reply ended. In-page trace: `idle_stop` at 15 004 ms. Earlier «45 s» readings were a test-harness artifact: Playwright `locator.textContent()` waits up to 30 s for a missing element, so the bar's disappearance was seen 30 s late; replaced with `count()`.
L21 (E2E, ack): turn sent → ack audible 1 970 ms, 1 854 ms (one ack per turn after `91112861f4f`); Irma's reply then cut the ack (4 151 ms). Before the fix a long tool turn heard two acks, and the end of an ack reopened the mic while the agent worked; both fixed and re-run.
L22 (E2E, barge-in): talking over the reply at t+12 421 ms cut it, bar back to `Listening` at t+13 712 ms; measurements view `interrupt_stop p50 440 ms`. A run without talking over recorded no interrupt (`interrupt_stop —`), so no self-interruption from the speakers; one earlier unexplained 441 ms sample did not reproduce.
L23 (E2E, measurements): `stt_final p50 11 228 ms` (measured from capture start, so it includes the spoken question), `first_audio p50 3 016 ms · p90 3 339 ms`, `interrupt_stop 440 ms`; `capture_start` and `first_visible` are never recorded by the hook — a known gap.
L24 (defect, dev only): adding a hook to `useLiveVoiceMode` while the dev runs makes the lazy chunk hot-swap without Fast Refresh, and React throws in `NativeChatLiveVoiceMount` (`getSnapshot` of null); «Reintentar» or a reload clears it and no fresh load reproduces it.
L25 (RDD, user decision): `inspect` offered `review.start` for the whole branch (84 paths, ~5 000 lines, encargos 01–04, target `sha256:7c930ffb…a52f`). Not started: the accumulated branch is not a valid candidate. Corrected risk: `30a27e2cef3` adds a new sealed credential store (`openai-compatible-tts-provider-store.ts`), Task Size item 2 on top of item 6. Robert's choice: «Revisar al partir en PRs» — when the branch is split into chained PRs, that credential-store slice goes alone and gets native review then.
L26 (user, verbatim): «el acuse de respaldo solo cuando el turno de verdad se alarga: herramientas activas y sin texto pasados unos 3–4 s (no a los 1,5–2), nunca en turnos rápidos; (2) un conjunto más amplio y natural de frases cortas, sin repetir la misma en turnos seguidos y localizadas («a ver…», «dame un segundo», «déjame revisar», «ya, lo miro»…); (3) si Irma ya escribió su propio acuse, el respaldo no suena.»
L27 (04d, `3a2629b5ffc`): fallback waits 3.5 s (3/3.5/4 s in Settings → Voz) and fires only while the agent works and has written no text this turn; «working with no text past the delay» stands in for «tools active», since a reply without tools writes text well before 3 s. Eight phrases per locale (es: «A ver…», «Dame un segundo.», «Déjame revisar.», «Ya, lo miro.», «Mmm, déjame ver.», «Un momento.», «Voy con eso.», «Lo estoy mirando.»), random without repeating the previous one. Any new assistant row with text marks the turn as written. A progress note that ends while the agent works keeps the turn with the agent. Tests: 7 in `live-voice-ack.test.ts`; `check:changed` 44/44.
L28 (04d E2E, speaker audio): greeting «Hola Irma, ¿cómo estás?» → one clip 3 377 ms after the turn was sent, Irma's reply («¡Hola de nuevo, Robert!…»), no acknowledgement. Tool task → Irma wrote «Claro, lo busco.», spoken at 2 900 ms; the fallback stayed silent (one clip only) and the bar returned to «Thinking…» after her note instead of reopening the mic. The fallback actually firing at 3.5 s is covered by unit tests only: with Irma's reinforced SOUL she acknowledges by herself.
