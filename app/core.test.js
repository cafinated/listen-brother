const assert = require('assert'), c = require('./web/core.js');
assert.deepEqual(c.paragraphs('A Title\nThis is a long line of text from a PDF that keeps going\nonto the next line and is hyphen-\nated here.\nNext one.'),
  ['A Title', 'This is a long line of text from a PDF that keeps going onto the next line and is hyphenated here.', 'Next one.']);
const long = 'Word, '.repeat(200) + 'end. ' + 'Short one.', beats = c.readingBeats(long);
assert(beats.every(b => b.say.length <= 300));
assert.equal(beats.map(b => b.say).join(' ').replace(/\s+/g, ' '), long);            // nothing lost
assert(c.readingBeats('One two three four, '.repeat(9) + 'and five six seven '.repeat(9) + 'end.')[0].say.endsWith('four,'));   // breaks at a comma, not mid-phrase
assert.equal(c.readingBeats('x'.repeat(700)).map(b => b.say).join('').length, 700);  // even with no spaces
assert.deepEqual(c.readingBeats('***\n\nSee https://a.b/c now.[12]'), [{ say: 'See link now.' }]);
assert.deepEqual([c.lessonWords(10000, 3), c.lessonWords(400, 20, 'teach'), c.lessonWords(400, 20), c.lessonWords(20, 10), c.lessonWords(9e5, 0)], [450, 600, 400, 300, 4500]);
assert.equal(c.fill('{{A}} {{B}}', { A: '$& {{B}}', B: 'b' }), '$& {{B}} b');         // the source cannot inject
assert.deepEqual(c.parseAnswer('```json\n{"scenes":[]}\n```'), { scenes: [] });
assert.throws(() => c.parseAnswer('I am sorry, I cannot open links.'), e => !e.refused);
assert.throws(() => c.parseAnswer('{"error":"Only a sign-in page."}'), e => e.refused && e.message === 'Only a sign-in page.');
assert.deepEqual(c.flatten([{ beats: ['a', ' ', 'b'] }, {}, { beats: ['c'] }]), [{ say: 'a', scene: 0, n: 0 }, { say: 'b', scene: 0, n: 2 }, { say: 'c', scene: 2, n: 0 }]);
const L = t => { const r = c.readInput(t); return [r.links, r.wish] };
assert.deepEqual(L('https://claude.ai/artifact/6pj#chapter-7 '), [['https://claude.ai/artifact/6pj#chapter-7'], '']);
assert.deepEqual(L('explain this https://a.com/x?y=1.'), [['https://a.com/x?y=1'], 'explain this .']);
assert.deepEqual(L('<https://a.com#b>\nhttps://b.com, www.c.com'), [['https://a.com#b', 'https://b.com', 'https://www.c.com'], '']);
assert.deepEqual(L('(https://en.wikipedia.org/wiki/Set_(maths))'), [['https://en.wikipedia.org/wiki/Set_(maths)'], '']);
assert.deepEqual(L('paulgraham.com/greatwork.html'), [['https://paulgraham.com/greatwork.html'], '']);
assert.deepEqual(L('See https://a.com. ' + 'Long text. '.repeat(30)), [[], '']);
assert.deepEqual(L('What is node.js?'), [[], '']);
assert.deepEqual([c.ticks([0, 97]), c.ticks([-3, 3]), c.ticks([5, 5])], [[0, 20, 40, 60, 80, 100], [-4, -2, 0, 2, 4], [5, 5.2, 5.4, 5.6, 5.8, 6]]);
assert.equal(c.onScreen('The N P V is a plan A tool for G P Us.'), 'The NPV is a plan A tool for GPUs.');
assert.deepEqual([c.cropRange(20, 50), c.cropRange(2, 99), c.cropRange(), c.cropRange(60, 20)], [[.16, .54], [0, 1], [0, 1], [0, 1]]);
assert.throws(() => c.flatten([]));
assert.deepEqual(c.flatten([{ beats: ['A: Hi.', 'B: So, why?'] }], true).map(b => b.who + b.say), ['AHi.', 'BSo, why?']);
assert.equal(c.flatten([{ beats: ['A: stays'] }])[0].say, 'A: stays');
const whole = JSON.stringify({ title: 'A "b" {', scenes: [{ title: '}]', visual: { items: [{ a: '\\"' }] }, beats: ['x'] }, { title: 'two', beats: ['y'] }], quiz: [{ q: 'z' }] });
const counts = [...whole].map((_, i) => c.partialLesson(whole.slice(0, i + 1)).scenes.length);
assert.deepEqual(counts, [...counts].sort()); assert.deepEqual(new Set(counts), new Set([0, 1, 2]));        // grows, never breaks
assert.deepEqual(c.partialLesson(whole), { title: 'A "b" {', scenes: JSON.parse(whole).scenes });
assert.deepEqual(c.sentences('One. Two three. नमस्ते। ठीक है।').map(s => s.trim()), ['One.', 'Two three.', 'नमस्ते।', 'ठीक है।']);
assert.deepEqual([0, .3, .99, 1].map(p => c.spokenAt(['One. ', 'Two three four. ', 'End.'], p)), [0, 1, 2, 2]);
const book = { title: 'B', text: 'One\n\nFirst text.\n\nTwo\n\nSecond.', chapters: [{ title: 'One', length: 16 }, { title: 'Two', length: 12 }] };
assert.deepEqual(c.chaptersOf(book).map(x => x.text), ['One\n\nFirst text.', 'Two\n\nSecond.']);
assert.deepEqual(c.readingScenes([book, { title: 'C', text: '***' }]).map(s => s.title + s.beats.length), ['One2', 'Two2']);
let q = c.reviewNext({ q: 1 }, false, 0); assert.equal(q.due, 2 * 864e5); q = c.reviewNext(q, true, 0); assert.equal(q.due, 5 * 864e5); q = c.reviewNext(q, true, 0); assert.equal(c.reviewNext(q, true, 0), null); assert.equal(c.reviewNext(q, false, 0).step, 0);
assert.deepEqual([c.newer('1.10', '1.9'), c.newer('1.2', '1.2.0'), c.newer('1.1', '1.2'), c.newer('', '1.2')], [true, false, false, false]);
console.log('core OK');
