// The film's words, spoken by the app itself: `TeachMe --check js:docs/film/narration.js` prints them as WAV files in base64.
const bella = 'af_bella', michael = 'am_michael', out = {};
for (const [name, speaker, text] of [
  ['pages', bella, 'Forty pages to read. Again.'],
  ['give', bella, "Hi, I'm Bella. Give it to me instead. A link, a PDF, a photo, or a whole book."],
  ['teach', bella, "I'll read it to you, or teach it step by step, with pictures."],
  ['lesson', bella, 'Both shops sell the same coffee. One charges six times more.'],
  ['theme', bella, "But here's the best part. It's custom. It's transparent. And it's your own."],
  ['ai', bella, 'Pick the AI that teaches you. Claude, ChatGPT, or a free model on your own Mac.'],
  ['voice', bella, 'Pick the voice, too. You can even replace me.'],
  ['michael', michael, "Hi, I'm Michael. We voices run on your Mac. So does reading text off your screen. That uses no AI credits at all."],
  ['code', michael, 'Nothing is hidden. Every line of code is open, and so is every prompt.'],
  ['help', bella, 'So make it yours. Add a voice. Add a language. Fix something small. Come build it with us.'],
  ['end', bella, 'Listen Brother. Stop reading. Start listening.'],
]) out[name] = await call('say', { text, voice: { engine: 'kokoro', speaker } });
return 'JSON' + JSON.stringify(out);
