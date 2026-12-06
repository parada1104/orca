# Fish Audio spoken-replies provider

Encargo 08 (`.git/encargos/08-fish-audio-tts.md`): add Fish Audio as one more provider of the existing spoken-replies (TTS) pipeline, chosen from the voice configurator. Branch `feat/fish-tts`; no push, no PR.

## Specs

- S1 Result: «Que Robert pueda elegir **Fish Audio** como proveedor de voz de los bots desde el configurador de voz de Orca, y que las respuestas que hoy se leen en voz alta suenen con la voz de Fish Audio. Hoy, al intentar configurarlo, el configurador muestra «Failed to load because no supported source was found».»
- S2 «Fish Audio debe entrar como un proveedor más de ese pipeline existente, no como un camino paralelo. El STT no se toca.»
- S3 API: «`POST https://api.fish.audio/v1/tts`» · «headers: `Authorization: Bearer <clave>`, `model: s3-pro-free`, `Content-Type: application/json`» · «cuerpo: `{"text": "...", "reference_id": "<voz>", "format": "mp3"}`» · «voz por defecto: `a728b3e3bda3425799f0555792b463ff` (no es secreta; que se pueda cambiar en la configuración)» · «200 → `audio/mpeg`. 400 = parámetros o reference_id inválido (error claro, sin reintento). 429 = límite: reintentar con backoff acotado.»
- S4 «Probable causa del error del configurador: el reproductor recibe un formato o fuente que no sabe reproducir (MP3 vs lo que espera el pipeline actual). Confírmalo antes de arreglarlo.»
- S5 Key (rewritten by L3): «la clave NO se lee de ~/.config/irma/fish.env. Va en el almacén cifrado de Orca, siguiendo el patrón que ya existe para OPENAI_API_KEY en src/cli/speech y src/main/speech: un comando 'orca speech fish-key set' que la recibe por stdin (uso: printf %s "$FISH_API_KEY" | orca speech fish-key set), y el proveedor Fish la toma de ese almacén. Variable FISH_API_KEY. Quita cualquier lectura de fish.env.» · «NUNCA imprimas, loguees, guardes en el repo, commitees ni pongas en el chat el valor de la clave.»
- S6 Out of scope: «Cuándo hablan los bots: deja intacto el comportamiento actual de «leer en voz alta» y del modo en vivo.»
- S7 Verification: «Tests unitarios del cliente Fish (éxito, 400, 429 con backoff, sin filtrar la clave en errores).» · «Typecheck y lint de lo tocado.» · «Prueba real: una síntesis contra la API con la clave real que devuelva audio reproducible por el pipeline.»

## Tasks

- T1 [S3,S5,S7] Fish client `src/main/speech/fish-audio-speech-client.ts` + unit tests; non-audio 2xx reported clearly (S4) · inline · commit: pending
- T2 [S5] Encrypted Fish key store + `orca speech fish-key set` (stdin), OPENAI_API_KEY pattern · inline · commit: pending
- T3 [S1,S2,S5,S6] Provider record `vendor`, dispatch in `speech:synthesize` and preview (key from the T2 store), configurator service choice · inline · commit: pending
- T4 [S7] Real synthesis against the API, gate, verify, report `.git/encargos/08-informe.md` · inline · commit: pending

## Log

- L1 User: «Lee y ejecuta el encargo completo en /Users/robert/proyectos/orca-voice/.git/encargos/08-fish-audio-tts.md (worktree actual feat/fish-tts). Al terminar escribe el informe que pide y la línea LISTO FISH-TTS.»
- L2 Cause (S4) probed with curl and the real key (not shown): the OpenAI-compatible path the configurator uses posts to `<base>/audio/speech`; Fish answers 404 `{"message":"no route serves this path"}` on `https://api.fish.audio/v1/audio/speech` and 404/308→405 HTML on the other base-URL variants. `POST /v1/tts` returns 200 `audio/mpeg` (MPEG ADTS layer III, 44.1 kHz); a bad `reference_id` returns 400 `{"message":"Reference not found"}`. So Fish cannot work through the OpenAI-compatible request shape, and MP3 itself plays (the pipeline already handles `audio/mpeg`). The configurator's own Listen/Test buttons swallow `play()` errors (`voice-sample-playback.ts:25`); the NotSupportedError text is only surfaced by `speakReply` (`spoken-reply.ts:136`), which is reached only when a 2xx body is not playable audio, since `audioMimeType` trusts any declared non-octet Content-Type.
- L3 User scope change: «Ajuste de alcance de Robert para el encargo 08 (replanifica si hace falta): la clave NO se lee de ~/.config/irma/fish.env. Va en el almacén cifrado de Orca, siguiendo el patrón que ya existe para OPENAI_API_KEY en src/cli/speech y src/main/speech: un comando 'orca speech fish-key set' que la recibe por stdin (uso: printf %s "$FISH_API_KEY" | orca speech fish-key set), y el proveedor Fish la toma de ese almacén. Variable FISH_API_KEY. Quita cualquier lectura de fish.env. Lo demás del encargo sigue igual.» No source code read fish.env; only the L2 curl probe did.
