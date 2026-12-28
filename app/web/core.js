// Text and lesson handling with no screen code. Checked by core.test.js.
const MAX_CHARS = 400000, MAX_PICTURES = 20;

// PDF text breaks at every line, web text at every paragraph. Join only what looks like one sentence.
function paragraphs(text) {
  const out = [];
  for (const block of text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2').split(/\n\s*\n/)) {
    let cur = '';
    for (const line of block.split('\n').map(l => l.trim()).filter(Boolean)) {
      const goesOn = cur && !/[.!?:]["”’)]*$/.test(cur) && (/^[\p{Ll}(]/u.test(line) || cur.length > 50);
      if (goesOn) cur += ' ' + line; else { if (cur) out.push(cur); cur = line; }
    }
    if (cur) out.push(cur);
  }
  return out;
}

// Pieces short enough for the voice, ending at sentences where possible.
function readingBeats(text, max = 300) {
  const beats = [];
  for (const p of paragraphs(text)) {
    let cur = '';
    const push = () => { if (/[\p{L}\p{N}]/u.test(cur)) beats.push({ say: cur.trim() }); cur = ''; };
    const spoken = p.replace(/https?:\/\/\S+/g, 'link').replace(/\[\d+\]/g, '');
    for (const { segment } of new Intl.Segmenter('en', { granularity: 'sentence' }).segment(spoken)) {
      const parts = segment.length <= max ? [segment] : segment.match(new RegExp(`.{80,${max - 2}}[,;:)]\\s|.{1,${max - 1}}\\s|.{1,${max}}`, 'gsu'));   // a comma sounds natural, a space is the fallback
      for (const part of parts) { if (cur.length + part.length > max) push(); cur += part; }
    }
    push();
  }
  return beats;
}

// Part of a page to show, as fractions. Claude's estimate gets some slack; nonsense shows the full page.
function cropRange(top, bottom) {
  if (!(top >= 0 && bottom <= 100 && bottom - top >= 5)) return [0, 1];
  return [Math.max(0, top - 4) / 100, Math.min(100, bottom + 4) / 100];
}
const wordCount = t => (t.match(/\S+/g) || []).length;
// Spoken words that fit the listener's time (0 = no limit), but no more than the material can fill. Teaching adds examples, so it may run longer than its source.
const PACE = 150, NO_LIMIT = 30;   // words a minute; shortcut: "Take your time" stops at 30 minutes, split into several lessons if people want more
function lessonWords(source, minutes, kind) {
  return Math.round(Math.min((minutes || NO_LIMIT) * PACE, Math.max(300, source * (kind === 'teach' ? 1.5 : 1))));
}
const fill = (template, values) => template.replace(/\{\{(\w+)\}\}/g, (m, k) => k in values ? values[k] : m);

// Claude's own "I can't do this" must reach the listener as a message, never as a lesson.
function parseAnswer(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  let x; try { x = JSON.parse(text.slice(a, b + 1)) } catch {}
  if (x?.error) throw Object.assign(new Error(String(x.error)), { refused: true });
  if (!x || !Array.isArray(x.scenes)) throw new Error('The answer was not a lesson.');
  return x;
}

// Turns scenes into a flat list of spoken beats that know their scene and place in it. In a conversation each beat starts with "A: " or "B: ".
function beatsOf(scenes, two) {
  return scenes.flatMap((s, scene) => (Array.isArray(s?.beats) ? s.beats : []).map((say, n) => ({ say, scene, n })).filter(b => typeof b.say === 'string' && b.say.trim()))
    .map(b => { const m = two && b.say.match(/^\s*([AB])\s*:\s*(\S[^]*)/); return m ? { ...b, say: m[2], who: m[1] } : b });
}
function flatten(scenes, two) {
  const beats = beatsOf(scenes, two);
  if (!beats.length) throw new Error('The lesson came back empty.');
  return beats;
}

// The title and every finished scene of an answer that is still being written, so listening can start early.
function partialLesson(text) {
  const start = /"scenes"\s*:\s*\[/.exec(text), scenes = [], title = /"title"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(text)?.[1];
  if (!start) return { title: '', scenes };
  for (let i = start.index + start[0].length, depth = 0, quoted = false, from = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue }
    if (c === '"') quoted = true;
    else if (c === '{' || c === '[') { if (!depth++) from = i }
    else if (c === '}' || c === ']') {
      if (!depth) break;   // the end of the scenes
      if (!--depth) try { scenes.push(JSON.parse(text.slice(from, i + 1))) } catch { break }
    }
  }
  return { title: title && start.index > text.indexOf(title) ? JSON.parse(title) : '', scenes };
}

// Sentences of one spoken part, and which one is being said once `part` (0 to 1) of it has played. shortcut: guessed from length, use the voice's own timings if it drifts
const sentences = text => [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)].map(s => s.segment);
function spokenAt(list, part) { let left = part * list.join('').length, i = 0; while (i < list.length - 1 && left >= list[i].length) left -= list[i++].length; return i }

// A book's text is its chapters with a blank line between them.
function chaptersOf(d) { let at = 0; return (d.chapters || []).map(c => { const text = d.text.slice(at, at + c.length); at += c.length + 2; return { title: c.title, text } }) }
const readingScenes = docs => docs.flatMap(d => (d.chapters ? chaptersOf(d) : [d]).map(c => ({ title: c.title, beats: readingBeats(c.text).map(b => b.say) }))).filter(s => s.beats.length);

// Missed quiz questions come back after 2, 5 and 14 days. A right answer moves on, a wrong one starts again. Returns null once it is learned.
const DAYS = [2, 5, 14];
function reviewNext(q, good, now) { const step = good ? (q.step ?? -1) + 1 : 0; return step < DAYS.length ? { ...q, step, due: now + DAYS[step] * 864e5 } : null }

const newer = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false };

// Links anywhere in what was typed. A few extra words are a wish about them; a long text with links in it is just text.
function readInput(typed) {
  const links = [];
  const left = typed.replace(/https?:\/\/[^\s<>"“”]+|(?<!\S)<?www\.[^\s<>"“”]+/gi, m => {
    m = m.replace(/^</, ''); let tail = '';
    while (/[.,;:!?'’*\]]$/.test(m) || (m.endsWith(')') && m.split(')').length > m.split('(').length)) { tail = m.at(-1) + tail; m = m.slice(0, -1) }
    links.push(/^http/i.test(m) ? m : 'https://' + m); return tail;
  }).replace(/[<>]/g, ' ').trim();
  const bare = /^(?:[\p{L}\d-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?$/u;
  if (!links.length && bare.test(typed.trim())) return { links: ['https://' + typed.trim()], text: '', wish: '' };
  if (!links.length || left.length > 200) return { links: [], text: typed, wish: '' };
  return { links: [...new Set(links)], text: '', wish: /[\p{L}\d]/u.test(left) ? left : '' };
}

// Round numbers for a chart axis that cover all values.
function ticks(values) {
  let a = Math.min(...values), b = Math.max(...values); if (a === b) b = a + 1;
  const rough = (b - a) / 5, power = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 5, 10].find(m => m * power >= rough) * power, out = [];
  for (let i = Math.floor(a / step + 1e-9); i <= Math.ceil(b / step - 1e-9); i++) out.push(+(i * step).toPrecision(12));
  return out;
}
// "N P V" is spelled out for the voice; on screen it reads better joined.
const onScreen = say => say.replace(/\b[A-Z](?: [A-Z]){1,}(?=s?\b)/g, m => m.replaceAll(' ', ''));
if (typeof module !== 'undefined') module.exports = { partialLesson, sentences, spokenAt, chaptersOf, readingScenes, reviewNext, newer, cropRange, paragraphs, readingBeats, lessonWords, PACE, fill, parseAnswer, flatten, readInput, ticks, onScreen };
