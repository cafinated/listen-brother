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

## Build it

You need an Apple silicon Mac with macOS 26 or later, and Xcode. For lessons you also need [Claude Code](https://claude.com/claude-code) or the [ChatGPT app](https://chatgpt.com/download), signed in.

```bash
app/build.sh
```

This makes `Listen Brother.app` in this folder. The first time it runs, it downloads the Kokoro voice, about 1.3 GB.

The logic test needs Node: `node app/core.test.js`

## Where things are

- `app/Sources/TeachMe`: the Mac side (AIs, voices, reading files and pages, saving)
- `app/web`: the screens
- `prompts`: what the AI is asked to do

Code by others is listed in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
