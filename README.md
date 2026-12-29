<img src="logos/listen-brother.svg" width="96" alt="">

# Listen Brother

A Mac app for people who would rather listen than read. Give it a link, YouTube video, PDF, photo, Word file, PowerPoint, EPUB book or pasted text, and it turns it into something you can hear.

- **Teach me** explains it step by step with pictures, then a quiz and one page of notes.
- **Summarize** speaks only the important points.
- **Read aloud** reads every word, without sending the text to an AI.

You say how much time you have, from 3 minutes to "Take your time". You can ask about anything you didn't understand, see the original beside the lesson, and keep files for one subject together in a project.

It can also:

- start playing while the rest of a lesson is still being made, and carry on by itself after a lost connection
- teach in English, Hinglish or Hindi, for beginners or for an exam, as one teacher or two people talking
- line things up in a playlist, light up each sentence as it is spoken, and shrink to a small window on top of other apps
- save a lesson as an audio file
- take a spoken question, and bring back quiz questions you got wrong some days later
- read part of your screen (Control Command L), text you select in other apps, or the page open in your browser

## What it uses

| | Choices in Settings |
|---|---|
| AI | Claude or ChatGPT on your own plan, or a model on your Mac through Ollama |
| Voice | Kokoro, Pocket, Paradee (with Hindi) or Apple's voices, all on your Mac |
| Page reader | Defuddle, Readability or the whole page |

Teach me, Summarize and questions send your material to the AI you choose. The app never sees your password: you sign in on the AI's own page. For a spoken question, Apple turns your voice into text, on your Mac when it can and otherwise on Apple's servers. Once a day the app asks GitHub if there is a newer version.

## Download

[Download Listen Brother](https://github.com/cafinated/listen-brother/releases/latest/download/Listen-Brother.zip), unzip it and move it to Applications. It runs only from there, and a new version replaces the old one, so you never have two. You need an Apple silicon Mac with macOS 26 or later.

Apple hasn't checked this app, so your Mac blocks it the first time. To open it anyway, try to open it once, then go to System Settings > Privacy & Security and press **Open Anyway**.

A welcome screen helps you connect your AI and pick a voice. Kokoro, the best one, is a 1.3 GB download. For lessons and summaries you also need [Claude Code](https://claude.com/claude-code) or the [ChatGPT app](https://chatgpt.com/download), signed in.

## Build it yourself

You also need Xcode.

```bash
app/build.sh
```

This makes `Listen Brother.app` in this folder.

The logic test needs Node: `node app/core.test.js`

The test inside the app: `"Listen Brother.app/Contents/MacOS/TeachMe" --check js:app/flow.test.js`

## Where things are

- `app/Sources/TeachMe`: the Mac side (AIs, voices, reading files and pages, saving)
- `app/web`: the screens
- `prompts`: what the AI is asked to do

Listen Brother is under the [MIT licence](LICENSE). Code by others is listed in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
