# Train your own wake word for Orca

Orca's default wake word engine is [openWakeWord](https://github.com/dscripka/openWakeWord). It runs on your computer, offline, with no account or API key. The built-in phrases are English ("hey jarvis", "alexa", "hey mycroft"). For your own phrase, such as "oye Irma" or "oye Cody", train a small `.onnx` model in Google Colab and load it in Orca.

You need a Google account for Colab. Orca itself never sends audio anywhere.

## 1. Open a notebook

- **Simplest:** openWakeWord's [Colab notebook](https://colab.research.google.com/drive/1q1oe2zOyZp7UsB3jJiQ1IFn8z5YfjwEb?usp=sharing), linked from its README. You type the phrase and run the cells.
- **More control:** [`automatic_model_training.ipynb`](https://colab.research.google.com/github/dscripka/openWakeWord/blob/main/notebooks/automatic_model_training.ipynb), where you choose how many samples and training steps to use.

In Colab choose **Runtime → Change runtime type → T4 GPU** before you run anything.

## 2. Set the phrase

The sample voices are English, so spell a Spanish phrase the way an English speaker would read it. Play the preview and adjust the spelling until it sounds right.

| Phrase   | Spelling to try  | Model name |
| -------- | ---------------- | ---------- |
| oye Irma | `oh yeh eer mah` | `oye_irma` |
| oye Cody | `oh yeh koh dee` | `oye_cody` |

In `automatic_model_training.ipynb`, set both in the cell that edits the config:

```python
config["target_phrase"] = ["oh yeh eer mah"]
config["model_name"] = "oye_irma"
```

Phrases of three or more syllables wake by mistake less often. More samples (`n_samples`) and more `steps` give a better model.

## 3. Train and download

Run the remaining cells in order. When training ends, download the `.onnx` file (in the automatic notebook, `my_custom_model/oye_irma.onnx`). Orca does not use the `.tflite` file.

Repeat with the next phrase for another bot.

## 4. Load it in Orca

1. Put the files somewhere permanent, such as `~/wake-words/oye_irma.onnx`.
2. Open **Settings → Voice → Wake word** and keep the engine on **openWakeWord (Local · Free)**.
3. For every bot: set **Wake word** to **My own model (.onnx)** and choose the file.
4. For one bot: choose the file beside its name under **Wake word per bot**. It wins over the shared one.
5. Set **Live mode listens** to **After the wake word**.

The first start downloads openWakeWord's two shared models (2.4 MB). They are checked against a known SHA-256 and kept beside Orca's speech models, so later starts work offline.

## 5. Tune it

- It wakes by mistake: raise **Detection threshold** toward 0.7–0.8.
- It misses you: lower it toward 0.3–0.4, or train again with more samples.

## If it does not start

| Message                            | What to do                                                                                                     |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| The keyword file could not be used | The path is wrong, or the file is not an openWakeWord `.onnx`. Check that you did not pick the `.tflite` file. |
| The models could not be downloaded | Check your connection and press **Download** in Settings → Voice.                                              |

## Licenses

openWakeWord's code is Apache 2.0. Its pre-trained phrases are [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), so they are for non-commercial use. Orca downloads them only when you use them and does not ship them. For a model you train, check the licenses of the datasets the notebook downloads.
