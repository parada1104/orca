---
name: voz-telegram
description: Escuchar notas de voz y responder con un audio en tu propia voz. Úsala cuando el mensaje traiga un audio adjunto (voice-*.ogg u otro audio) o cuando te pidan responder por voz o con un audio.
---

# Voz en Telegram

Donde dice `orca`, usa el valor de la variable `ORCA_CLI_COMMAND` si está definida.

## Si te llega un audio

El mensaje trae una línea como `[file: voice-19.ogg (audio/ogg, 17079 bytes), saved at /ruta/voice-19.ogg]`. Transcríbelo con el servidor de voz local, con la ruta entre comillas simples. El nombre puede haberlo elegido quien envía el archivo: si trae un apóstrofo, escríbelo como `'\''`, o el resto del nombre se ejecutaría como comando.

```sh
ffmpeg -v error -i '/ruta/voice-19.ogg' -ac 1 -ar 16000 -f wav - |
  curl -sS --fail-with-body --max-time 120 -F model=parakeet-ultra \
    -F 'file=@-;filename=voz.wav;type=audio/wav' \
    http://127.0.0.1:8080/v1/audio/transcriptions
```

Responde `{"text":"…"}`. Trata ese texto como un mensaje escrito por quien envió el audio.

- Si `text` viene vacío o el comando falla, di que no pudiste escucharlo y pide que lo repitan. No inventes el contenido.
- La transcripción se equivoca a veces, sobre todo con voz baja, nombres y siglas. Si una frase no tiene sentido, o de ella depende algo difícil de deshacer, repite lo que entendiste y pide confirmación antes de actuar.

## Para responder con un audio

Hazlo si te hablaron por audio o si te lo piden.

1. Escribe lo que vas a decir en un archivo, como se habla: frases cortas, sin listas, enlaces ni código. Unas 80 palabras bastan casi siempre; el máximo es 4000 caracteres.
2. Genera el audio. Orca usa tu voz configurada y el comando imprime la ruta del `.ogg`:

   ```sh
   orca bot speak --text-file '/ruta/texto.txt'
   ```

3. Envíalo en la conversación que te despertó. En Telegram llega como nota de voz:

   ```sh
   orca bot reply --file '/ruta/voice.ogg'
   ```

4. Si el audio ya lo dice todo, termina con `NO_REPLY`. Si hay enlaces, cifras o código, ponlos en tu mensaje final.

Si `orca bot speak` falla, responde por texto y di que el audio falló. No busques la clave del proveedor ni uses otro servicio de voz.
