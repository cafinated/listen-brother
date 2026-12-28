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
console.log('core OK');
