import type { OpenWakeWordPreset } from '../../../../shared/speech/wake-word/openwakeword-config'
import type { SpeechModelDownloadFile } from '../../../../shared/speech/speech-types'

const RELEASE = 'https://github.com/dscripka/openWakeWord/releases/download/v0.5.1'

function releaseFile(name: string, sizeBytes: number, sha256: string): SpeechModelDownloadFile {
  return { name, url: `${RELEASE}/${name}`, sizeBytes, sha256 }
}

/** Every wake word, preset or custom, runs on these two. */
export const OPENWAKEWORD_BASE_FILES = {
  melspectrogram: releaseFile(
    'melspectrogram.onnx',
    1_087_958,
    'ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f'
  ),
  embedding: releaseFile(
    'embedding_model.onnx',
    1_326_578,
    '70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f'
  )
}

/** Downloaded, never bundled: openWakeWord licenses its trained presets CC BY-NC-SA 4.0. */
export const OPENWAKEWORD_PRESET_FILES: Record<OpenWakeWordPreset, SpeechModelDownloadFile> = {
  hey_jarvis: releaseFile(
    'hey_jarvis_v0.1.onnx',
    1_271_370,
    '94a13cfe60075b132f6a472e7e462e8123ee70861bc3fb58434a73712ee0d2cb'
  ),
  alexa: releaseFile(
    'alexa_v0.1.onnx',
    854_246,
    '6ff566a01d12670e8d9e3c59da32651db1575d17272a601b7f8a39283dfbae3e'
  ),
  hey_mycroft: releaseFile(
    'hey_mycroft_v0.1.onnx',
    857_691,
    'c2a311e8fa1338de89c31b3b46dc4dffd4af2f9a8d6ddead48893c2d301b1f18'
  )
}
