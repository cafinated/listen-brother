# Come build it with us

Thank you for looking. Small changes are very welcome, and so are first-timers.

## Good places to start

| I want to… | Open this |
|---|---|
| Make the teacher better | `prompts/teach.md`, `prompts/summarize.md`, `prompts/ask.md` |
| Add a language for lessons | `app/web/app.js` (search for `hinglish`) and the Language list in `app/web/index.html` |
| Add a voice | `app/Sources/TeachMe/Voices.swift` |
| Suggest a model that reads text in pictures | `READS` in `app/web/settings.js`, and `Local.read` in `app/Sources/TeachMe/AI.swift` |
| Add an AI | `app/Sources/TeachMe/AI.swift` |
| Read a new kind of file | `app/Sources/TeachMe/Source.swift` and `Archive.swift` |
| Add a kind of picture | `app/web/visuals.js` |
| Change how it looks | `app/web/index.html` |
| Test on your Mac | Spoken questions, reading the screen and headphone buttons need more people trying them |

## Run it

You need an Apple silicon Mac with macOS 26 or later, and Xcode.

```bash
app/build.sh
```

This makes `Listen Brother.app`. Move it to Applications, because it runs only from there.

## Check it

The logic test needs Node:

```bash
node app/core.test.js
```

The tests inside the real app:

```bash
"Listen Brother.app/Contents/MacOS/TeachMe" --check js:app/flow.test.js
```

```bash
node app/eyes.test.js
```

## Send it

1. Fork the project and make your change on a branch.
2. Keep it to one idea. For something big, open an issue first so we can agree on it.
3. Run the logic test, and add a line to it if you changed logic.
4. Open a pull request. Say what changed, and add a picture if it is something you can see.

A few habits of this project:

- Use what macOS and the browser already have before adding a library.
- Use short, plain words on the screen. The people who use this app don't like reading.
- What can run on the Mac should run on the Mac.

Found a security problem? Open an issue that says only that you found one, without the details, and we'll agree on a private way to talk.

Be kind. By sending a change you agree that it is shared under the [MIT licence](LICENSE).
