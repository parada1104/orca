# Encargo 04 — Tres controles de voz en el compositor y modo en vivo

Spec: `.git/encargos/04-modo-en-vivo.md` (verbatim). Branch `feat/bot-voice-live`. No push, no PR.

## Specs

S1 «**Dictado**: ya existe (botón de micrófono del compositor). Se mantiene.»
S2 «**Modo en vivo** (nuevo): una conversación manos libres con el bot. Escucha, detecta que terminaste de hablar, envía el mensaje, el bot responde en voz (usando el bloque `spoken` y el respaldo que ya existen) y vuelve a escuchar. Se sale con un botón o con la tecla Esc.» «estado visible (escuchando / pensando / hablando), silenciar el micrófono y terminar.»
S3 «**Leer respuestas en voz alta**: hoy existe como ajuste global y como botón por mensaje. Agrega también un botón en el compositor para activarlo o desactivarlo en el chat.»
S4 «Configuración: en Ajustes → Voz, un interruptor por cada opción nueva (modo en vivo, leer en voz alta). Los botones nuevos solo aparecen en el compositor cuando su opción está habilitada.»
S5 «Reutiliza la captura, el VAD y el STT que ya tiene el dictado (`src/renderer/src/components/dictation`, `src/main/speech`) en vez de crear otra ruta de audio. El TTS es el de los encargos anteriores.»
S6 «Mientras el bot habla, el micrófono no debe transcribir su propia voz. La interrupción (hablar encima para cortarlo) es deseable; si complica mucho, déjala fuera y dilo en el reporte.»
S7 «Tests unitarios de la máquina de estados del modo en vivo y de la visibilidad de los botones según la configuración; `pnpm check:changed` en verde; un fixture del compositor con los tres botones.»
S8 «Sigue la guía de estilo de Orca (`docs/STYLEGUIDE.md`, `docs/styleguide/native-chat.md`) y los textos con i18n.»
S9 «La prueba E2E con el Orca dev la haces **cuando yo te avise**… Hasta entonces, el reporte puede cerrar sin E2E, dejando claro que falta.»
S10 «Commits locales por unidad en `feat/bot-voice-live`; sin push ni PR. Comentarios en inglés y mínimos.» «Diff upstream-friendly.»

## Tasks

- T1 (S2,S6,S7) Pure live-mode state machine + composer control visibility, with unit tests.
- T2 (S4) `VoiceSettings.liveVoiceMode` and the Settings → Voz switch, with its fixture.
- T3 (S2,S5,S6) Live-mode store + hook driving the existing dictation capture/VAD/STT and the existing TTS; status bar with mute and exit, Esc to leave.
- T4 (S1,S2,S3,S4,S8) Composer buttons: keep dictation, add live mode and read aloud, each gated by its setting; i18n copy.
- T5 (S3) Read-aloud honours the composer toggle in the chat.
- T6 (S7) Composer fixture with the three buttons, `pnpm check:changed`, local commits.

## Log

L1 (user, verbatim): «Lee y ejecuta de principio a fin el encargo en /Users/robert/proyectos/orca-voice/.git/encargos/04-modo-en-vivo.md. Termina con LISTO encargo-04.»
L2 (user, verbatim): «Continúa el encargo 04 donde quedaste hasta LISTO encargo-04 (si ya lo escribiste, responde solo OK).»
L3 (decision): the `gentle-ai-explore` subagent reported unavailable, so the map was read inline; work continues without delegating.
L4 (decision, S6): interruption is left out; capture stops for the whole spoken reply, so the mic never hears the bot.
