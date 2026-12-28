<img src="logos/listen-brother.svg" width="96" alt="">

# Listen Brother

A Mac app for people who would rather listen than read. Give it a link, PDF, photo, Word file or pasted text, and it turns it into something you can hear.

- **Teaching** explains it step by step with pictures, then a quiz and one page of notes.
- **Summarize** speaks only the important points.
- **Reading** reads every word, without sending the text to an AI.

You say how much time you have, from 3 minutes to "Take your time". You can ask about anything you didn't understand, see the original beside the lesson, and keep files for one subject together in a project.

## What it uses

| | Choices in Settings |
|---|---|
| AI | Claude or ChatGPT on your own plan, or a model on your Mac through Ollama |
| Voice | Kokoro, Pocket, Paradee (with Hindi) or Apple's voices, all on your Mac |
| Page reader | Defuddle, Readability or the whole page |

Teaching, Summarize and questions send your material to the AI you choose. The app never sees your password: you sign in on the AI's own page.

## Download

[Download Listen Brother](https://github.com/cafinated/listen-brother/releases/latest/download/Listen-Brother.zip), unzip it and move it to Applications. You need an Apple silicon Mac with macOS 26 or later.

Apple hasn't checked this app, so your Mac blocks it the first time. To open it anyway, try to open it once, then go to System Settings > Privacy & Security and press **Open Anyway**.

The first time it speaks, it downloads the Kokoro voice, about 1.3 GB. For lessons and summaries you also need [Claude Code](https://claude.com/claude-code) or the [ChatGPT app](https://chatgpt.com/download), signed in.

## Build it yourself

You also need Xcode.

```bash
app/build.sh
```

This makes `Listen Brother.app` in this folder.

The logic test needs Node: `node app/core.test.js`

## Where things are

- `app/Sources/TeachMe`: the Mac side (AIs, voices, reading files and pages, saving)
- `app/web`: the screens
- `prompts`: what the AI is asked to do

Listen Brother is under the [MIT licence](LICENSE). Code by others is listed in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
