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
- T9 (S7,S9) `pnpm check:changed` 44/44 green, fixtures shot; E2E pending Robert's go-ahead.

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
L10 (slice boundary): the branch is one feature slice of ~4200 authored lines because 04 and 04b were merged into one assignment; the reviewable units are the four commits T2, T3/T4/T5/T8, T7 and T6.
