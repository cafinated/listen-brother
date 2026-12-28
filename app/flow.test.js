// The parts that need no AI, run inside the app: "Listen Brother.app/Contents/MacOS/TeachMe" --check js:app/flow.test.js
const log = [], ok = (name, yes) => log.push((yes ? 'ok   ' : 'FAIL ') + name);
const until = async (f, what) => { for (let i = 0; !f(); i++) { if (i > 200) throw new Error('stuck: ' + what); await pause(50) } };
ok('welcome comes first', !$('welcome').hidden); $('wGo').click(); ok('then the start screen', !$('home').hidden);

// Reading and the playlist
$('m-reading').click(); $('input').value = 'First text. It is short.'; $('later').click(); await until(() => queue.length === 1, 'playlist 1');
$('input').value = 'Second text. Also short. And a third sentence.'; $('later').click(); await until(() => queue.length === 2, 'playlist 2');
ok('playlist is shown', $('queue').children.length === 2 && !$('playQ').hidden);
$('playQ').click(); await until(() => main, 'first'); ok('first plays', lesson.meta.title.startsWith('First') && queue.length === 1);
$('rate').value = '2'; $('rate').onchange(); await until(() => lesson.meta.title.startsWith('Second'), 'second follows'); ok('second follows by itself', queue.length === 0);
await until(() => au.readyState > 1, 'sound'); track.pos = track.length[0] - .5; light(); ok('last sentence is lit', script.querySelector('.now .lit')?.textContent.startsWith('And a third'));
track.pos = 0; light(); ok('first sentence is lit', $('cap').querySelector('.lit').textContent.startsWith('Second'));
await until(() => !playing, 'end'); ok('stops at the end', true); ok('speed is remembered', localStorage.rate === '2'); goHome(); await lastSave; await showLibrary();
ok('both in history', ['First text', 'Second text'].every(t => $('history').textContent.includes(t)));
$('history').querySelector('[title="Add to the playlist"]').click(); ok('history to playlist', queue.length === 1); $('queue').querySelector('.x').click(); ok('and off again', !queue.length);

// Chapters: pick one, keep only that
const book = d => ({ text: 'One\n\nFirst chapter text.\n\nTwo\n\nSecond chapter text.', title: 'Book', ...d }), b = await call('open', book());
const whole = { ...b, chapters: [{ title: 'One', length: 24 }, { title: 'Two', length: 25 }] }; setMode('teach');
const picking = pickChapters([whole]); await until(() => !$('chapters').hidden, 'chapters'); ok('nothing chosen yet', $('chapterGo').disabled);
const boxes = $('chapterList').querySelectorAll('input'); boxes[1].click(); ok('one chosen', !$('chapterGo').disabled); $('chapterGo').click(); const [only] = await picking;
ok('only that chapter', only.text === 'Two\n\nSecond chapter text.' && only.title === 'Book: Two'); setMode('reading'); ok('reading keeps the book', (await pickChapters([whole]))[0] === whole); goHome();

// A lesson that grows while it plays, then waits, then ends
docs = [only]; const scene = t => ({ title: t, beats: ['A: ' + t + ' one.', 'B: ' + t + ' two?'], visual: { kind: 'cards', alt: '', items: [{ title: t, text: 'x', at: 0 }] } });
const l = { meta: { id: newId(), title: 'Live', mode: 'teach', docs: [only.id], two: true, making: true, opened: Date.now(), done: 0 }, made: { title: 'Live', scenes: [scene('First')] }, asks: [], idx: 0, pos: 0 };
play(l); ok('speakers are not read out', main.beats[0].say === 'First one.' && main.beats[1].who === 'B'); ok('two voices', voiceOf(main, main.beats[0]).speaker !== voiceOf(main, main.beats[1]).speaker);
await until(() => waiting, 'waiting'); ok('waits for more', playing && $('time').textContent.includes('coming')); extend(l, [scene('Second')]); ok('carries on', !waiting && main.idx === 2 && $('segs').children.length === 2);
l.made.quiz = [{ q: 'Why?', options: ['Right', 'Wrong'], why: 'So.' }]; delete l.meta.making; quiz(); notes(); await until(() => !$('quiz').hidden, 'quiz'); ok('quiz opens at the end', true);
[...$('quiz').querySelectorAll('.opt')].find(x => x.textContent === 'Wrong').click(); ok('missed question kept', missed.length === 1 && missed[0].due > Date.now());
missed[0].due = 0; goHome(); await showLibrary(); ok('offered again', !$('again').hidden); $('again').click(); [...$('review').querySelectorAll('.opt')].find(x => x.textContent === 'Right').click(); ok('comes back later', missed[0].step === 1);

// Voices
ok('Hindi text gets a Hindi voice', /hf_|hi-IN/.test(voiceOf({ hindi: false }, { say: 'नमस्ते' }).speaker)); ok('English does not', voiceOf({ hindi: false }, { say: 'Hello' }).speaker === 'af_bella');
goHome(); $('pick').blur(); return log.join('\n');
