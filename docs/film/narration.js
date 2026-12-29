// The film's words, spoken by the app itself: `TeachMe --check js:docs/film/narration.js` prints them as WAV files in base64.
const bella = 'af_bella', michael = 'am_michael', out = {};
for (const [name, speaker, text] of [
  ['pages', bella, 'Forty pages to read. Again.'],
  ['give', bella, 'Give it to Listen Brother instead. A link, a PDF, a photo, or a whole book.'],
  ['modes', bella, 'Then choose how you want to listen.'],
  ['read', bella, 'Read aloud reads you every word, and lights up each sentence as it goes.'],
  ['sum', bella, 'Short on time? Say how many minutes you have, and Summarize tells you only what matters.'],
  ['teach', bella, 'And Teach me explains it like a good teacher. Step by step, with pictures.'],
  ['lesson', bella, 'Both shops sell the same coffee. One charges six times more.'],
  ['why', bella, 'So what are people paying for? Everything around the cup.'],
  ['ask', bella, "Didn't get it? Just ask, and it explains it another way."],
  ['quiz', bella, 'Then a quick quiz, and one page of notes to keep.'],
  ['screen', bella, 'See something on your screen? Drag over it, and listen.'],
  ['models', bella, 'You choose the AI, and you choose the voice.'],
  ['michael', michael, 'Like mine. Some even run free, right on your Mac.'],
  ['open', bella, "And it's all transparent and open source. So come build it with us."],
  ['end', bella, 'Listen Brother. Stop reading. Start listening.'],
]) out[name] = await call('say', { text, voice: { engine: 'kokoro', speaker } });
return 'JSON' + JSON.stringify(out);
