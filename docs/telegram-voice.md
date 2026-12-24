# Voz de los bots en Telegram

Un bot entiende las notas de voz que recibe y responde con otra, en la voz que tiene en Orca.

| Pieza                                                          | Qué hace                                                                                                                   |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `orca bot speak`                                               | Texto → OGG/Opus con la voz del bot (su `ttsOverride`) o, si no tiene, la de Settings → Voice. Imprime la ruta del archivo |
| [`voz-telegram`](../examples/bot-skills/voz-telegram/SKILL.md) | Skill del bot: transcribe el audio entrante y responde con `orca bot speak` y `orca bot reply --file`                      |
| `sendVoice`                                                    | Orca envía a Telegram como nota de voz los archivos OGG/Opus. El resto sigue saliendo como foto o documento                |

La síntesis ocurre dentro de Orca y solo sale el audio: la clave del proveedor no se imprime, no se devuelve y no se copia.

Requisitos: `ffmpeg` en el PATH del bot y, para transcribir, el servidor de voz local en `http://127.0.0.1:8080` con `parakeet-ultra`.

## Activarla en un bot

Desde la raíz del repo. Debe ser una carpeta real, porque Orca ignora los enlaces simbólicos:

```sh
BOT=irma
mkdir -p "$HOME/.orca/bots/$BOT/skills"
cp -R examples/bot-skills/voz-telegram "$HOME/.orca/bots/$BOT/skills/"
```

Para desactivarla, borra `~/.orca/bots/<bot>/skills/voz-telegram`.

## Probarla

```sh
orca bot speak --bot irma --text 'Hola Robert, soy Irma.' --out ./irma.ogg   # gasta saldo del proveedor
```

Desde Telegram: envía a Irma una nota de voz («Irma, ¿me escuchas? Respóndeme con un audio») y comprueba que entendió, que suena con su voz y que llega como nota de voz.

## Límites conocidos

- **Voz baja:** `parakeet-ultra` confundió la frase «audio mío» dicha en voz baja. La skill pide confirmar lo dudoso; el modelo no se cambia sin decisión de Robert.
- **Proveedor sin configurar:** si el bot pide un proveedor sin clave guardada, Orca habla con la voz global, igual que en la lectura en voz alta.
- **Textos largos:** el proveedor tiene 30 segundos para responder. Cerca de los 4000 caracteres puede agotarse.
- **Servidores remotos:** una respuesta admite 4 MB. Un audio largo sin comprimir puede superarlos y el comando lo dice.
- **Quien bloquea las notas de voz** en Telegram recibe el audio como documento.
