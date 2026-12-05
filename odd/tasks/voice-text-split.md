# Encargo 03 — Bifurcación voz/texto y bot «Cody Voz»

Spec: `.git/encargos/03-voz-y-texto.md` (verbatim). Branch `feat/bot-voice-tts`. No push, no PR.

## Specs

S1 «Si una respuesta del asistente trae un bloque `<!-- spoken: ... -->` (el primero que aparezca), el TTS dice **solo ese texto** y **no se ve en pantalla**.» «Tanto el botón play/stop como «Read replies aloud» usan esta regla.»
S2 «Si el texto hablable supera un umbral razonable (del orden de 450 caracteres, unos 30 s), se dice el primer párrafo hablable y una frase de cierre localizada, por ejemplo «El resto está en pantalla.» (en español con el idioma de Orca en español). Por debajo del umbral se lee entero, como ahora.»
S3 «Con «Read replies aloud» activo, los textos cortos que el asistente escribe antes de usar herramientas en un turno (por ejemplo «Dale, reviso el PR») también se dicen, una vez cada uno y sin repetirse al re-renderizar. Los largos no se dicen.»
S4 «Bot «Cody Voz» en el perfil aislado (`~/.orca-voice-dev`), con el agente `pi` si el selector lo permite y su `SOUL.md` copiado tal cual de `/Users/robert/.orca/bots/cody-2/reports/cody-voz-SOUL.md`. Solo lees ese archivo; no toques nada más en `~/.orca`.»
S5 «Prueba de punta a punta con Cody Voz» con pregunta corta entera, pedido largo con bloque o respaldo, aviso de avance dicho, y evidencia del log del servidor de voz más capturas.
S6 «Tests unitarios de la extracción del bloque y del respaldo; `pnpm check:changed` en verde.»
S7 «El diff debe poder ir upstream: el bloque se llama `spoken` (en inglés) y la lógica no depende de que el bot hable español.»

## Tasks

- T1 (S1,S2,S7) `spoken-block.ts` + 13 unit tests. done `0a9e2cf5e0b`
- T2 (S1) Strip the block from the transcript and from every preview surface. done `f361f552007`, `96b1ecbaedb`, `a62df1e9cc8`
- T3 (S1,S2) Both TTS paths use `replySpeechText` and the localized closing line. done `f361f552007`
- T4 (S3) Short pre-tool notes spoken once via `spokenProgressText`. done `f361f552007`
- T5 (S4) Bot «Irma» (renamed by Robert) with `agent: pi` and SOUL verbatim. done
- T6 (S5,S6) E2E + `pnpm check:changed` 44/44. done

## Log

L1 (user, verbatim): «Nuevo encargo: lee y ejecuta de principio a fin .git/encargos/03-voz-y-texto.md (ruta relativa al repo). Termina con LISTO encargo-03.»

L2 (Robert, verbatim): «el bot se llama «Irma», no «Cody Voz»» y «quitarle a Irma las menciones a Cody». Bot creado como `Irma` (`~/.orca-voice-dev/bots/irma`), `bot.json` con `agent: pi`, `SOUL.md` copiado verbatim (2449 B, 0 menciones a «Cody`).
L3 (Robert, verbatim): «lo lanzaste con ORCA_BACKGROUND_LAUNCH=1 y la ventana queda oculta... Desde ahora, el dev siempre visible.» Dev relanzado sin esa variable.
L4 (E2E corto): «Irma, salúdame en una sola frase corta.» → respondió «¡Hola, Robert! Aquí estoy, lista para trabajar contigo.» y se dijo entera (`POST /audio/speech 200`).
L5 (E2E con herramientas, `/tmp/enc03-a.json`): «Revisa cuántos archivos .ts hay en src/main/speech...» → una sola locución a t+11 s (388 B de cuerpo JSON), la respuesta final; ninguna nota de avance sonó.
L6 (E2E largo, `/tmp/enc03-b.json`): pedido de revisión de TTS con varias herramientas, 83 s → una sola locución a t+58 s (404 B); la propia Irma escribió «No te pude ir contando el avance». El transcript no mostró el bloque hablado, pero las tarjetas de bot sí; corregido en `96b1ecbaedb`y`a62df1e9cc8`, y verificado después: `leak: false`.

L7 (Robert, verbatim): «no fuerces a Irma a hablar durante las herramientas ni le pidas avances en el prompt de prueba, para no sesgarla... Pídele las tareas como lo haría Robert y reporta qué hizo ella sola.»
L8 (defecto real y arreglo, `b46cc432219`): el agente escribe el bloque **sin** `-->`; el recorte no lo veía y el comentario se veía en la fila del sidebar. `spokenBlockRange` cierra en el fin de párrafo cuando falta el comentario de cierre; 2 tests nuevos. Sidebar limpio después (`hasComment: false`).
L9 (E2E natural A): «Irma, ¿cuántos archivos de test hay en src/shared/speech y cómo se llaman?» → 1 locución a t+12 s, 244 B, empieza «Hay ci…» y cierra con «…está en pantalla.» (respaldo por longitud); en pantalla, los 5 archivos con su nombre. Sin aviso previo.
L10 (E2E natural B): «Irma, revisa cómo quedó el aislamiento del perfil dev…» → 1 locución a t+66 s, 450 B, empieza «El ais…» y cierra igual; en pantalla, la revisión del commit `f59dc12`. Sin avisos durante los 66 s: no apareció ninguna fila de texto intermedia, así que la regla de avisos no tenía qué leer.
