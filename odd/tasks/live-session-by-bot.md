# Live voice session bound to a bot (encargo 06, delivery 1)

Branch `feat/live-voice-session` (from `dev`). No commit, push or PR: Robert has not authorized them; changes stay uncommitted.
Design base: `.git/encargos/05-informe.md`, alternative A. Read until `## Log`.

## Specs

- S1 «Una sesión en vivo está atada a un bot y a una ventana concreta. Si Robert la inicia en el chat de Irma, la sesión es de esa conversación aunque él mire otros chats, otros bots u otros chats de Irma. No sigue el foco. Sigue siendo la misma sesión hasta que Robert la detiene explícitamente (en el chat de ese bot; más adelante también desde la ventana flotante).»
- S2 «Deja el controlador con una interfaz estrecha y serializable (estado: bot, fase, silenciado, duración, nivel del micrófono; órdenes: iniciar, detener, silenciar, interrumpir) para que esa ventana la consuma después por IPC.» (The floating UI itself is delivery 2, not now.)
- S3 «El texto nunca queda en el input del chat: la transcripción va a un buffer del turno y se envía directo a la sesión del bot. Si Robert silencia el micrófono antes de que se envíe, lo ya dicho se envía a la sesión (silenciar = cerrar el turno y enviar), no queda como texto sin enviar.»
- S4 «Controlador global de la sesión en vivo (junto a DictationController), dueño explícito (ventana, workspace, conversación/sesión del bot) fijado al pulsar el botón, no por foco.»
- S5 «Destino de dictado tipo sumidero; envío directo con la vía existente (`sendMessageToAgent`), esperando a que se asienten las entregas del turno; si no es `sent`, no se pierde texto (borrador de esa conversación + aviso).»
- S6 «Envío solo del texto del propio turno (por runId arrancado); el input nunca es fuente. Desmontar u ocultar una vista no cancela nada. Elimina la carrera del texto viejo.»
- S7 «TTS de la conversación dueña decidido por el controlador, aunque su chat no esté en pantalla; sin lecturas dobles con la fila. Fuera del modo en vivo, la lectura normal sigue como hoy.»
- S8 «Una sola sesión en vivo a la vez (iniciar en otro bot detiene la anterior o lo impide, decide tú y explícalo).»
- S9 «Lo de Orca minimizado/tapado (medidor, temporizadores, throttling) es de la entrega 2; no lo hagas ahora salvo que sea necesario para que esto funcione.» «Cambios en archivos de upstream: mínimos y aditivos (sincronización semanal con upstream).»
- S10 «Prueba de invariante que falle si se revierte el arreglo (turno solo con texto de su runId; desmontar no descarta; el input no se envía).» «Chequeos del repo que correspondan a lo cambiado.»
- S11 «E2E en el Orca dev con perfil aislado (no toques el Orca instalado ni ~/.orca): iniciar en vivo en un bot, cambiar a otro chat/bot a mitad de frase, comprobar que el mensaje llega a la sesión del primero y no a su input; volver y dictar otra frase y comprobar que llega la nueva; silenciar a mitad y comprobar que lo dicho se envía; que la respuesta suene con su chat fuera de pantalla. Entrada de voz simulada como ya hiciste antes. Capturas como evidencia.»
- S12 «Resumen en `.git/encargos/06-informe.md` (qué cambió, archivos, pruebas y E2E con evidencia, riesgos, lo pendiente) y la línea final `LISTO 06`.»

## Decisions

- D1 (S8): pressing live mode in another bot's chat stops the running session and starts one owned by the new chat. It is an explicit press, there is one microphone, and refusing would force a detour to the old chat.
- D2 (S1): stop ends the session: the capture is cancelled and the unsent words of the open turn are dropped, like hanging up. Mute is the way to send what was said.
- D3 (S3): mute while a turn is open stops (finishes) the dictation instead of cancelling it; the turn closes and its words are sent. The live machine lets `turn-sent` through while muted.
- D4 (S7): while live mode is on, rows never speak and never mark agent text; the controller reads the owner's session (kept subscribed while hidden) and speaks its replies through the shared `spoken-reply` player and `spokenMessageIds`. Live mode off: rows behave as before.
- D5 (S9): upstream hooks are the dictation sink (`dictation-insertion-target.ts`, `dictation-control-events.ts`, `DictationController.tsx`, ~30 lines) and one mount line in `AppRootSurfaces.tsx`.

## Tasks

- T1 S5,S6,S9 dictation sink target (`DictationSink`, `dispatchDictationControl('start', {sink})`) · inline · done, uncommitted
- T2 S3,S6,S10 pure turn core `voice/live-voice-turns.ts` + invariant test · inline · done (7/7; reverting the started-run guard fails 2), uncommitted
- T3 S1,S2,S3,S4,S5,S8 global `LiveVoiceSessionController` + owner in `chat-voice-store`, composer button/bar bound to owner, `use-live-voice-mode.ts` removed · worker (partial) + inline fixes · done, uncommitted
- T4 S7 owner TTS in controller, rows silent in live mode · worker · done, uncommitted
- T5 S10 repo checks · inline · done: `pnpm check:changed --base=dev` 42/42, 94 voice tests
- T6 S11 E2E isolated dev profile, simulated voice via speaker, screenshots · inline · done (run 4, evidence `.git/encargos/06-e2e/`)
- T7 S12 report `.git/encargos/06-informe.md` · done
- T8 L8 progress notes in live mode (owner controller, no doubles, ack kept) · inline · done (`voice/live-voice-speakable.ts` + test 5/5, E2E 06b run 3)
- T9 L8 Esc stops only from the owner chat or the live bar; dictation Esc ignores sink runs · inline · done (`voice/live-voice-esc-scope.ts` + test 2/2, E2E 06b run 3)

## Log

- L1 (user, verbatim): «Lee y ejecuta el encargo /Users/robert/proyectos/orca-voice/.git/encargos/06-sesion-en-vivo-por-bot.md (se apoya en tu informe 05-informe.md de la misma carpeta). Sin commit, push ni PR. Termina con LISTO 06.»
- L2: `pnpm test <file>` fails in this worktree before vitest (native provider-exec build, xcrun). Run tests with `pnpm exec vitest run --config config/vitest.config.ts <file> --maxWorkers=2`.
- L3: explorer map: structured session read owner `getStructuredAgentSessionReadOwner` / `useStructuredAgentSessionRead({sessionId,target,isVisible:true,isViewed:false,showsReplyText:true})` (pass `isViewed:false` or the chat is marked read) plus the hold in `use-structured-agent-session-hold.ts`; reference null reader `components/bots/BotGroupSessionReader.tsx`. Draft: `appendNativeChatDraftCache(structuredAgentSessionDraftScopeKey(sessionId), text)`; `structuredAgentSessionIdOfDraftScope(draftScopeKey)`. Settled reply = session not working + last assistant message; spoken text `replySpeechText(words, t('components.native-chat.speakReply.restOnScreen','The rest is on screen.'))` with `nativeChatAgentRowWords`.
- L4: worker returned partial: AppRootSurfaces max-lines (401>400) -> controller mounted inside DictationController instead; it staged the deletion of use-live-voice-mode.ts (kept staged: the test-file-runners check reads the index).
- L5: inline fixes after review/E2E: mute then unmute before idle dropped the open turn (now the turn closes first, then listening restarts); E2E run 1 cut the phrase when switching chats mid-phrase (main-thread block made the turn-end tick see silence) -> a tick after a >3x gap does not decide; React Doctor false positive `listen` renamed `openTurn`.
- L6: E2E run 4 (all pass): switch to Cody at 2.2 s -> full phrase reached Irma's session, both inputs empty, Irma's reply (4.9 s clip) played with Cody on screen; second phrase arrived; mute at 2.6 s sent «Última prueba Irma. Cuéntame en una.»; leave removed the bar. Run 3 started Cody's session (script clicked Cody's still-mounted button; product correct). Output volume dropped to 69-75 during capture, restored to 100; Orca dev closed.
- L7: native assess unassessable (untracked files need a declaration assess cannot take; no commit authorized). Risk: none named (sink is an optional parameter; non-live starts take the identical path).
- L8 (user, verbatim): «Verifiqué tus 94 pruebas, bien. Un ajuste antes de cerrar la entrega: que en el modo en vivo se sigan leyendo las notas cortas de avance del bot dueño mientras trabaja (antes las leía la fila; Robert valora que Irma hable mientras usa herramientas), sin lecturas dobles y respetando el acuse de respaldo. Y que Esc solo detenga la sesión si el foco está en el chat dueño o en la barra en vivo, no desde cualquier parte de Orca. Pruebas y E2E corto de ambas cosas, informe en 06-informe.md (sección nueva) y LISTO 06b. Sin commit.»
- L9 (user): before using the mic or Mac audio (afplay, speaker clips, Orca dev with voice) stop and ask: Robert talks to Irma in the installed Orca at the same time. Later go-ahead: run the audio E2E, close it, leave output volume 100 and input 17.
- L10: E2E 06b run 2 showed the note unspoken: while the tool runs the trailing row is the wordless tool row and was picked; fixed by picking the last owner row with words (RED test first). Run 3 (voice, Cody on screen): spoken `A ver…` (ack1) → `Voy a mirar la hora ahora.` (note) → final reply, no duplicates; Esc in Cody composer and search kept the session, Esc in Irma composer stopped it. TTS was routed through a logging proxy 8081 for attribution and restored to 8080. Checks: 101 voice tests, check:changed 42/42.
