const $ = i => document.getElementById(i), au = $('au'), root = document.documentElement;
function el(t, s, p) { const e = document.createElement(t); if (s != null) e.textContent = onScreen(String(s)); if (p) p.append(e); return e }
/// One of the page's own icons.
const ui = (name, p) => { const e = svgEl('svg', { class: 'ui', 'aria-hidden': 'true' }, p); svgEl('use', { href: '#i-' + name }, e); return e };
const call = (op, args = {}) => webkit.messageHandlers.app.postMessage({ op, ...args });
const say = e => String(e?.message || e);

// What the user chose in Settings; settings.js draws the screen.
const S = Object.assign({ ai: 'claude', model: { claude: 'opus', chatgpt: '' }, voice: 'kokoro', speaker: { kokoro: 'af_bella' }, reader: 'defuddle', eyes: 'apple', hindi: '', added: [] }, JSON.parse(localStorage.settings || '{}'));   // added: { kind: ai|voice|reader|eyes, where: claude|chatgpt|local, address, model, speaker, name }

// ---- Look ----
const setTheme = t => { root.dataset.theme = t; const other = t === 'dark' ? 'Light mode' : 'Dark mode'; $('tD').replaceChildren(ui(t === 'dark' ? 'sun' : 'moon')); $('tD').title = other; $('tD').ariaLabel = other; call('theme', { dark: t === 'dark' }) };
setTheme(localStorage.theme || 'light');
$('tD').onclick = () => { localStorage.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; setTheme(localStorage.theme) };

const APP = document.title;
let mini = false, project = null;   // project: { meta: { id, name, docs: [doc info] } }
function setMini(on) { mini = on; document.body.classList.toggle('mini', on); $('miniB').ariaLabel = $('miniB').title = on ? 'Full size' : 'Small window that stays above other apps'; call('mini', { on }) }
function screen(name) {
  for (const s of ['home', 'busy', 'settings', 'welcome', 'chapters', 'review', 'pQueue', 'pHistory']) $(s).hidden = name !== s;
  if (mini && name !== 'player' && name !== 'busy') setMini(false);
  for (const e of ['header', 'main', 'footer']) document.querySelector(e).hidden = name !== 'player';
  $('side').hidden = ['player', 'busy', 'welcome'].includes(name); showNav(); if (name === 'home') showTime();
}
/// Marks where the user is in the sidebar.
function showNav() { for (const [b, s] of [['newB', 'home'], ['navQ', 'pQueue'], ['navH', 'pHistory'], ['tG', 'settings']]) $(b).ariaCurrent = !$(s).hidden && !(s === 'home' && project) ? 'page' : null }
for (const [b, s] of [['navQ', 'pQueue'], ['navH', 'pHistory']]) $(b).onclick = () => { project = null; naming(false); goHome(); screen(s) };

// ---- Start screen ----
const TIMES = [3, 5, 10, 15, 20, 0];   // minutes; 0 is "Take your time"
const timeText = m => m ? m + ' minutes' : 'Take your time';
const minutesText = m => m <= 1 ? 'a minute' : m + ' minutes';
// Measured: the first part, up to 5 minutes long, takes Claude or ChatGPT about a minute.
const startsIn = () => !['claude', 'chatgpt'].includes(S.ai) ? 'A model on this Mac can take several minutes to begin.' : 'You can start listening in about a minute.';
const timeStops = TIMES.map((m, i) => { const b = el('button', null, $('stops')); el('span', m ? m + ' min' : 'Take your time', b); b.type = 'button'; b.tabIndex = -1; b.onclick = () => { $('time0').value = i; $('time0').oninput() }; return b });
function showTime() {
  const i = +$('time0').value, m = TIMES[i]; timeStops.forEach((b, k) => b.className = k === i ? 'on' : ''); $('time0').setAttribute('aria-valuetext', timeText(m)); $('timeB').replaceChildren(timeText(m), ui('down'));
  $('timeHint').textContent = m ? `About ${m} minutes to listen, less if there isn't much to cover.` : 'No rush: everything important, with more examples. Up to 30 minutes.';
  $('modeS').textContent = { teach: 'Explains it step by step with pictures, then a quiz. ' + startsIn(), summarize: 'Speaks only the important points, with one page of notes. ' + startsIn(), reading: 'Reads every word. Stays on your Mac.' }[mode];
}
$('time0').value = localStorage.time || 2;
$('time0').oninput = () => { localStorage.time = $('time0').value; showTime() };
const NAMES = { teach: 'Lesson', summarize: 'Summary', reading: 'Reading' };
let mode, files = [], defaults = {}, job = 0;
// Who it is for, in which language, and told by whom. These go to the AI as they are.
const LEVELS = { new: 'A curious adult with no background in the topic.', some: 'Someone who already knows the basics. Skip the simplest parts and go further into how and why.', exam: 'A student revising for an exam. Stress definitions, the points most likely to be asked and the common mistakes.' };
const LANGS = { en: '', hinglish: 'Language: Hinglish, the way friends in Indian cities really talk, Hindi sentences with the common English words left in English. In beats write the Hindi words in Devanagari and the English words in English letters, because a Hindi voice reads them. In titles, pictures, quiz and notes write Hinglish in English letters.', hindi: 'Language: simple everyday Hindi in Devanagari for everything the listener hears or sees, so beats, titles, labels, quiz and notes. Only JSON keys and the values of "kind" and "icon" stay in English. A sentence may end with a danda.' };
const TWO = 'Tell it as a conversation between two people. A knows this well. B is a curious friend who reacts, asks what the listener would ask and sometimes guesses wrong. Start every beat with "A: " or "B: " and change speaker often. This is the only place a colon is allowed.';
for (const k of ['level', 'lang', 'two']) { $(k).value = localStorage[k] || $(k).options[0].value; $(k).onchange = () => localStorage[k] = $(k).value }
const options = () => ({ time: TIMES[$('time0').value], level: $('level').value, lang: $('lang').value, two: $('two').value === 'two', extra: $('extra').value.trim() });
const promptKey = () => 'prompt-' + mode;
function setMode(m) {
  mode = m; for (const k in NAMES) $('m-' + k).ariaPressed = k === m;
  $('claude').hidden = m === 'reading'; $('promptT').textContent = 'Edit the instructions for the AI'; $('prompt').value = localStorage[promptKey()] || defaults[m] || ''; showTime();
}
for (const k in NAMES) $('m-' + k).onclick = () => setMode(localStorage.mode = k);
setMode(localStorage.mode in NAMES ? localStorage.mode : 'teach');
$('extra').value = localStorage.extra || ''; $('extra').onchange = () => localStorage.extra = $('extra').value;
$('moreB').onclick = () => { const open = $('more').hidden; $('more').hidden = !open; $('moreB').ariaExpanded = open; $('moreB').textContent = open ? 'Less' : 'More' };
const ready = call('prompts').then(([teach, summarize, ask]) => { defaults = { teach, summarize, ask }; setMode(mode) });
$('prompt').onchange = () => { if ($('prompt').value === defaults[mode]) localStorage.removeItem(promptKey()); else localStorage[promptKey()] = $('prompt').value };
$('reset').onclick = () => { localStorage.removeItem(promptKey()); $('prompt').value = defaults[mode] };

const note = (text, info) => { $('homeErr').textContent = text; $('homeErr').classList.toggle('info', !!info) };   // info: news, not a problem
const setFiles = f => {
  files = [...f]; note(''); $('files').replaceChildren();
  for (const x of files) { const c = el('span', x.name, $('files')), b = el('button', null, c); ui('x', b); b.ariaLabel = 'Leave out ' + x.name; b.onclick = () => setFiles(files.filter(y => y !== x)) }
};
setFiles([]);
$('pick').onclick = () => $('picker').click();
$('picker').onchange = () => { setFiles($('picker').files); $('picker').value = '' };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag') });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag') });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drag'); if ($('home').hidden) return; if (e.dataTransfer.files.length) setFiles(e.dataTransfer.files); else $('input').value = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text') });
addEventListener('paste', e => { if (!$('home').hidden && e.clipboardData.files.length) { e.preventDefault(); setFiles(e.clipboardData.files) } });
const base64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(f) });

let clock;
function busy(title, text) {
  clearInterval(clock); screen('busy'); $('manual').hidden = true; $('busyS').className = ''; $('busyT').textContent = title;
  const t0 = Date.now(), tick = () => $('busyS').textContent = text + ' ' + Math.round((Date.now() - t0) / 1000) + 's'; tick(); clock = setInterval(tick, 1000);
}
function goHome(error = '', info = false) { job++; asking++; queueOn = waiting = false; starting = null; clearInterval(clock); keepPlace(); stopAudio(); call('cancel'); screen('home'); note(error, info); showLibrary() }
$('tNew').onclick = $('stop').onclick = () => goHome();

// ---- Library: material, lessons and projects are files in the app's own folder ----
const store = (kind, x) => call('save', { kind, id: x.meta.id, json: JSON.stringify(x) });
const load = async (kind, id) => JSON.parse(await call('load', { kind, id }));
const newId = () => crypto.randomUUID();
const loadDocs = async ids => (await Promise.all(ids.map(id => load('docs', id)))).map(d => ({ ...d.meta, text: d.text }));
const saved = d => ({ id: d.id, title: d.title, pages: d.pages, words: d.words });

function entry(parent, title, hint, open, remove, on) {
  const r = el('div', null, parent), b = el('button', null, r); r.className = 'item' + (on ? ' on' : ''); el('b', title, b); if (hint) { const s = el('span', hint, b); s.className = 'hint' } b.onclick = open;
  const x = el('button', null, r); ui('x', x); x.className = 'x'; x.title = 'Move to the Bin'; x.setAttribute('aria-label', 'Move ' + title + ' to the Bin'); x.onclick = remove; return x;
}
/// A saved lesson with how far the user got.
function lessonRow(parent, l) {
  const left = l.making ? 'not finished yet' : l.done >= .99 ? 'finished' : l.left ? (l.left > 1 ? l.left + ' minutes left' : 'a minute left') : Math.round(l.done * 100) + '%';
  const x = entry(parent, l.title, [NAMES[l.mode], left, new Date(l.opened).toLocaleDateString('en', { day: 'numeric', month: 'short' })].join(', '), () => { ++job; resume(l.id) }, () => remove('lessons', l)), b = playable(x);
  const bar = el('span', null, b); bar.className = 'done'; el('i', null, bar).style.width = l.done * 100 + '%';
  const p = el('button'); ui('listadd', p); p.className = 'x'; p.title = 'Add to the playlist'; p.ariaLabel = 'Add ' + l.title + ' to the playlist'; p.onclick = () => { queue.push({ id: newId(), title: l.title, mode: l.mode, lesson: l.id }); keepQueue() }; x.before(p);
}
/// Gives a row a play button in front and its text on two lines.
function playable(x) { const b = x.parentNode.firstChild, d = el('span'), t = el('span'); d.className = 'disc'; ui('play', d); t.className = 'what'; t.append(...b.children); b.append(d, t); return b }
async function showLibrary() {
  const [projects, lessons] = await Promise.all([call('list', { kind: 'projects' }), call('list', { kind: 'lessons' })]);
  const mine = project?.meta.id, P = $('projects'), H = $('history'), R = $('recent'); for (const e of [P, H, R]) e.replaceChildren();
  projects.sort((a, b) => a.name.localeCompare(b.name)).forEach(p => entry(P, p.name, String(p.docs.length), () => openProject(p.id), () => remove('projects', p), p.id === mine).parentNode.firstChild.prepend(ui('folder')));
  lessons.sort((a, b) => b.opened - a.opened).forEach(l => lessonRow(H, l)); if (!lessons.length) el('p', 'Everything you listen to is saved here, so you can hear it again.', H).className = 'hint';
  // The start screen offers what is not finished, or everything in the open project.
  const recent = lessons.filter(l => mine ? l.project === mine : l.done < .99).slice(0, mine ? 100 : 4); recent.forEach(l => lessonRow(R, l)); $('recentT').textContent = !recent.length ? '' : mine ? 'In this project' : 'Carry on';
  $('homeT').textContent = project ? project.meta.name : 'What do you want to listen to?'; $('home').classList.toggle('proj', !!project); showNav(); showQueue(); showAgain();
  $('input').placeholder = project ? 'Add a link, text or a file to this project' : 'Paste a link or text, or drop a PDF, photo, Word, PowerPoint or EPUB file here';
  $('addD').hidden = !project; $('docs').hidden = !project?.meta.docs.length; $('docs').replaceChildren();
  project?.meta.docs.forEach(d => {
    const r = el('div', null, $('docs')), l = el('label', null, r), c = el('input', null, l), x = el('button', null, r); ui('x', x); r.className = 'item'; c.type = 'checkbox'; c.checked = !project.off?.has(d.id);
    c.onchange = () => { project.off ??= new Set(); c.checked ? project.off.delete(d.id) : project.off.add(d.id) };
    el('span', d.title, l); el('span', d.words.toLocaleString('en') + ' words', l).className = 'hint'; x.className = 'x'; x.title = 'Remove from project'; x.setAttribute('aria-label', 'Remove ' + d.title);
    x.onclick = async () => { project.meta.docs = project.meta.docs.filter(o => o !== d); await store('projects', project); await tidy([d.id]); showLibrary() };
  });
}
async function remove(kind, meta) {
  if (kind === 'lessons') { queue = queue.filter(q => q.lesson !== meta.id); keepQueue(); missed = missed.filter(q => q.lesson !== meta.id); keepMissed() }
  await call('delete', { kind, id: meta.id }); if (project?.meta.id === meta.id) project = null;
  await tidy(meta.docs.map(d => d.id || d)); showLibrary();
}
// Material goes to the Bin once nothing uses it any more.
async function tidy(ids) {
  const used = new Set((await Promise.all(['projects', 'lessons'].map(kind => call('list', { kind })))).flat().flatMap(m => m.docs.map(d => d.id || d)).concat(queue.flatMap(q => q.docs || [])));
  for (const id of ids) if (!used.has(id)) await call('delete', { kind: 'docs', id });
}
function naming(on) { if (on && $('home').hidden) goHome(); $('pform').hidden = !on; $('form').hidden = on; if (on) { $('homeT').textContent = 'New project'; $('pname').value = ''; $('pname').focus() } }
async function openProject(id) { naming(false); project = id ? await load('projects', id) : null; if ($('home').hidden) goHome(); note(''); await showLibrary() }
$('newB').onclick = () => openProject(null);
$('addP').onclick = () => naming(true); $('pcancel').onclick = () => { naming(false); showLibrary() };
$('pform').onsubmit = async e => { e.preventDefault(); const name = $('pname').value.trim(); if (!name) return; const p = { meta: { id: newId(), name, docs: [] } }; await store('projects', p); openProject(p.meta.id) };

/// Opens everything typed, pasted or chosen, and saves it. Returns the full material plus any words typed next to a link.
async function takeInput(isMine) {
  const typed = $('input').value.trim(), { links, text, wish } = readInput(typed), found = [];
  const jobs = [...files.map(f => async () => ({ name: f.name, data: await base64(f) })), ...links.map(url => async () => ({ url })), ...(text ? [async () => ({ text })] : [])];
  try { for (const j of jobs) { found.push(await call('open', { ...await j(), reader: readerChoice(), eyes: eyesChoice() })); if (!isMine()) throw new Error('Cancelled') } } catch (e) { await tidy(found.map(d => d.id)); throw e }
  if (project && found.length) { project.meta.docs.push(...found.map(saved)); await store('projects', project) }
  $('input').value = ''; setFiles([]); return { found, wish };
}
$('addD').onclick = async () => {
  if (!files.length && !$('input').value.trim()) { note('Add a link, some text or a file first.'); return }
  const mine = ++job; note('Adding…', true); $('addD').disabled = true;
  try { await takeInput(() => mine === job); note(''); showLibrary() } catch (e) { if (mine === job) note(say(e)) } finally { $('addD').disabled = false }
};
/// Everything the user wants to use now, and what to do with it.
async function gather(use) {
  const mine = ++job, kept = project ? project.meta.docs.filter(d => !project.off?.has(d.id)) : [];
  if (!files.length && !$('input').value.trim() && !kept.length) { note('Add a link, some text or a file first.'); return }
  busy('Opening it…', 'Getting the text.');
  try {
    const { found, wish } = await takeInput(() => mine === job), old = await loadDocs(kept.map(d => d.id));
    if (mine !== job) return;
    const material = await pickChapters([...old, ...found]); if (mine === job) await use(material, wish);
  } catch (e) { if (mine === job) goHome(say(e)) }
}
$('start').onclick = () => gather((material, wish) => make(mode, material, wish));
$('later').onclick = () => gather((material, wish) => { queue.push({ id: newId(), title: titleOf(material), mode, docs: material.map(d => d.id), wish, o: options(), project: project?.meta.id }); goHome(); keepQueue() });
const titleOf = material => material[0].title + (material.length > 1 ? ' and more' : '');

/// Books are too long for one lesson, so the user picks chapters. Reading keeps the whole book.
async function pickChapters(material) {
  if (mode === 'reading' || !material.some(d => d.chapters)) return material;
  clearInterval(clock); screen('chapters'); const L = $('chapterList'); L.replaceChildren(); const picks = new Map();
  for (const d of material.filter(d => d.chapters)) {
    el('h3', d.title, L); const box = el('div', null, L), list = chaptersOf(d); box.className = 'opts'; picks.set(d, list);
    for (const c of list) { const l = el('label', null, box); c.box = el('input', null, l); c.box.type = 'checkbox'; el('span', c.title, l); el('span', wordCount(c.text).toLocaleString('en') + ' words', l).className = 'hint' }
  }
  const count = () => { const n = [...picks.values()].flat().filter(c => c.box.checked); $('chapterGo').disabled = !n.length; $('chapterS').textContent = n.length ? n.reduce((a, c) => a + wordCount(c.text), 0).toLocaleString('en') + ' words chosen' : 'Choose at least one chapter.' }; L.onchange = count; count();
  await new Promise(ok => $('chapterGo').onclick = ok); busy('Opening it…', 'Getting the chapters.');
  const out = [];
  for (const d of material) {
    const list = picks.get(d), some = list?.filter(c => c.box.checked); if (!list || some.length === list.length) { out.push(d); continue }
    if (some.length) out.push(await call('open', { text: some.map(c => c.text).join('\n\n'), title: d.title + ': ' + some[0].title + (some.length > 1 ? ' and ' + (some.length - 1) + ' more' : '') }));
  }
  await tidy(material.filter(d => !out.includes(d)).map(d => d.id)); return out;
}

// ---- Playlist: saved lessons, or material that is made into one when its turn comes ----
let queue = JSON.parse(localStorage.queue || '[]'), queueOn = false, starting = null;   // starting: leaves the list only once it plays, so a failure doesn't lose it
const keepQueue = () => { localStorage.queue = JSON.stringify(queue); showQueue() };
function showQueue() {
  const Q = $('queue'); Q.replaceChildren(); $('playQ').hidden = !queue.length; $('queueN').textContent = queue.length || '';
  queue.forEach(q => { const x = entry(Q, q.title, NAMES[q.mode] + (q.lesson || q.mode === 'reading' ? '' : ', made when its turn comes'), () => playQueued(q), () => { queue = queue.filter(x => x !== q); keepQueue(); tidy(q.docs || []) }); x.title = 'Remove from the playlist'; playable(x) });
  if (!queue.length) el('p', 'Nothing here yet. Press Add to playlist beside Start, or the list button on anything in History, and they play one after another.', Q).className = 'hint';
}
async function playQueued(q) {
  const mine = ++job; queueOn = true; starting = q;
  if (q.lesson) return resume(q.lesson);
  try { const material = await loadDocs(q.docs); project = q.project ? await load('projects', q.project).catch(() => null) : null; if (mine === job) make(q.mode, material, q.wish, q.o) } catch (e) { goHome(say(e)) }
}
$('playQ').onclick = () => playQueued(queue[0]);

// ---- Making a lesson, summary or reading ----
// lesson: { meta: { id, title, mode, docs: [ids], project, projectName, session, ai, lang, two, making, part, opened, done }, request (only while making), made, asks, idx, pos }
let docs = [], lesson = null, request = '', wanted = null;
const isPicture = d => d.pages === 1 && d.words < 5;
async function make(kind, material, wish = '', o = options()) {
  docs = material; wanted = { kind, material, wish, o }; const mine = ++job;
  const text = docs.map(d => d.text).join('\n\n'), words = wordCount(text);
  const fresh = made => ({ meta: { id: newId(), title: made?.title || titleOf(docs), mode: kind, docs: docs.map(d => d.id), project: project?.meta.id || '', projectName: project?.meta.name || '', session: '', lang: o.lang, two: o.two, opened: Date.now(), done: 0 }, made, asks: [], idx: 0, pos: 0 });
  if (kind === 'reading') { if (!readingScenes(docs).length) return goHome('There are no words to read here. Teach me can explain a picture.'); return play(fresh()) }
  if (text.length > MAX_CHARS) return goHome('This is too much for one lesson (about ' + Math.round(words / 1000) + ' thousand words). Pick fewer files or one chapter, or use Read aloud.');
  if (words < 8 && !docs.some(d => d.pages)) return goHome('That is too short to work with. Paste a link, more text or a file.');
  await ready;
  const target = lessonWords(words, o.time, kind), minutes = Math.round(target / PACE), template = localStorage['prompt-' + kind] || defaults[kind];
  let extra = [o.extra, wish, o.time ? '' : 'The listener is in no hurry. Cover every important idea at an easy pace, with more examples.', LANGS[o.lang], o.two && TWO].filter(Boolean).join('\n- ') || 'None';
  const all = docs.flatMap((d, n) => [...Array(d.pages).keys()].map(i => ({ doc: d.id, i, label: `Document ${n + 1}, page ${i + 1}:` }))), pages = all.slice(0, MAX_PICTURES);
  if (all.length > pages.length) extra += `\n- Only the first ${MAX_PICTURES} pages are attached as pictures. The text covers everything.`;
  const source = docs.map((d, n) => `<document number="${n + 1}" title="${d.title.replace(/["<>]/g, '')}">\n${d.text || '(Only a picture. Look at the attached page.)'}\n</document>`).join('\n');
  request = fill(template, { MINUTES: String(minutes), WORDS: String(target), SCENES: String(Math.max(3, Math.round(target / 90))), LISTENER: LEVELS[o.level], EXTRA: extra, SOURCE: source, ICONS: Object.keys(ICONS).join(' ') });
  if (!template.includes('{{SOURCE}}')) request += '\n\n<source>\n' + source + '\n</source>';
  busy(aiName() + (kind === 'teach' ? ' is preparing your lesson' : ' is summarizing'), `About ${minutesText(minutes)} to listen. ${startsIn()}`);
  make.useAnswer = answer => { const made = parseAnswer(answer); flatten(made.scenes); job++; play(fresh(made)) };
  if (mine === job) return write({ prompt: request, pages, kind, name: docs[0].title, words: target, parts: Math.ceil(minutes / 5) }, fresh);
}

// Sends the request and plays the answer while it is still being written. If the connection drops, asks for only what is missing.
// Longer lessons are made in parts of about 5 minutes in one chat: listening starts sooner, and one long answer comes out far shorter than asked.
const pause = ms => new Promise(r => setTimeout(r, ms));
const dropped = e => /internet|connection|network|offline|ENOTFOUND|overloaded/i.test(say(e));
const rest = scenes => '\n\n<already_heard>' + JSON.stringify(scenes, (k, x) => k === 'svg' ? undefined : x) + '</already_heard>\nYour answer was cut off after these ' + scenes.length + ' scenes, and the listener has heard them. Return the same JSON with only the scenes that come after them. The length above is for the whole lesson. Scene numbers in "figures" still count from the first scene.';
const partOf = (k, n, words) => n < 2 ? '' : `\n\nThis one is long, so give it to me over ${n} replies, called parts, of about ${Math.round(words / n)} spoken words, or ${Math.max(3, Math.round(words / n / 80))} scenes, each. No files are needed, your reply is the JSON itself. Reply now with only part ${k}. ` + (k === 1 ? 'First plan what each part covers. Then begin with the big picture and the first ideas. Do not sum up yet.'
  : k < n ? 'Carry on where the last part stopped, with the next ideas. Do not repeat anything and do not sum up yet. If too little is left to fill it, end the lesson in this part and add "notes", and "quiz" if it was asked for.' : 'This is the last part. Cover what is left, then close the whole lesson.')
  + (k < n ? ' Return the same JSON with only the new scenes, without "quiz" and "notes".' : ' Return the same JSON with only the new scenes, plus "notes", and "quiz" if it was asked for, about all parts. Scene numbers in "figures" count from the first scene of part 1.');
let streaming = null;
function streamed(id, text) { if (streaming?.id === id) streaming.add(text) }
function status(text, again) { $('live').replaceChildren(); if (text) el('span', text + ' ', $('live')); if (again) el('button', 'Try again', $('live')).onclick = again }
async function write(req, fresh, l = null) {
  const mine = job, parts = req.parts || 1, making = () => status(parts > 1 ? 'You can listen now. Part ' + ((l.meta.part || 0) + 1) + ' of ' + parts + ' is being made.' : 'You can listen now. The rest is still being made.');
  let bad = 0, drops = 0, session = ''; if (l) making();
  for (;;) {
    const base = l ? l.made.scenes.length : 0, part = (l?.meta.part || 0) + 1, resume = !!session, id = session || newId(); let raw = '', restarted = false;
    const take = made => {
      if (l) return extend(l, made.scenes.slice(l.made.scenes.length - base));
      if (!beatsOf(made.scenes).length) return;
      l = fresh({ title: made.title, scenes: made.scenes }); l.request = req; l.meta.making = true; l.meta.ai = S.ai; play(l); making();
    };
    streaming = { id, add(text) {
      if (mine !== job || restarted) return;
      if (text != null) { raw += text; return take(partialLesson(raw)) }
      if (l && l.made.scenes.length > base) { restarted = true; call('cancel', { session: id }) } else raw = '';   // a second try would tell it differently, so ask for the rest instead
    } };
    try {
      // The first part is quick so listening can start. Nobody waits for the others, so they get more thought.
      const { text, session: chat } = await call('ask', { ai: { ...aiChoice(), effort: part > 1 ? 'medium' : 'low' }, session: id, resume, prompt: (resume ? '' : req.prompt + (base ? rest(l.made.scenes) : '')) + partOf(part, parts, req.words), pages: resume ? [] : req.pages, name: req.name, project: project?.meta.name || '' });
      if (mine !== job) return;
      const made = parseAnswer(text); if (!l) flatten(made.scenes); take(made); bad = drops = 0;
      if (part < parts && !made.notes) { l.meta.part = part; session = chat; making(); store('lessons', l); continue }
      Object.assign(l.made, { quiz: made.quiz, notes: made.notes }); Object.assign(l.meta, { title: l.made.title || l.meta.title, session: chat, ai: S.ai }); delete l.meta.making; delete l.meta.part; delete l.request;
      if (lesson === l) { $('title').textContent = l.meta.title; $('tQ').hidden = !l.made.quiz?.length; $('tA').disabled = false; quiz(); notes(); status(''); update(); if (waiting) { waiting = false; finished() } } return store('lessons', l);
    } catch (e) {
      if (mine !== job) return;
      if (e.refused && !l) return goHome(aiName() + ' could not use this: ' + say(e));
      session = '';   // that chat may be broken or gone, so the next try sends everything again
      if ((restarted || dropped(e)) && drops++ < 5) {
        const text = 'The connection dropped. I carry on by myself when it is back.'; if (l) status(text); else busy(aiName() + ' is waiting', text);
        await pause(3000 * drops); while (mine === job && !navigator.onLine) await pause(2000); if (mine !== job) return; if (l) making(); continue;
      }
      if (resume) continue;
      const unusable = !/^(Claude|ChatGPT|That took|I couldn|The model|“)/.test(say(e)); if (unusable && !bad++) continue;
      const text = unusable ? 'The answer from ' + aiName() + " wasn't a usable lesson." + (localStorage['prompt-' + req.kind] ? ' Your edited prompt may be the cause; try restoring the original.' : '') : say(e);
      if (l) { if (waiting) { waiting = playing = false; update() } return status('The rest could not be made. ' + text, () => write(req, null, l)) }
      clearInterval(clock); $('busyT').textContent = "That didn't work"; $('busyS').className = 'err'; $('busyS').textContent = text; $('manual').hidden = false; return;
    }
  }
}
/// Adds scenes to the lesson that is playing.
function extend(l, added) {
  if (!added.length) return; const from = l.made.scenes.length; l.made.scenes.push(...added); if (lesson !== l || !main) return;
  beatsOf(added, l.meta.two).forEach(b => { b.scene += from; main.beats.push(b); main.length.push(guess(b)) });
  if (track !== main) return; outline(); draw(); update(); if (waiting && main.idx + 1 < main.beats.length) { waiting = false; go(main.idx + 1) }
}
$('retry').onclick = () => make(wanted.kind, wanted.material, wanted.wish, wanted.o);
$('copy').onclick = async () => { await call('copy', { text: request }); $('copy').textContent = 'Copied'; setTimeout(() => $('copy').textContent = 'Copy the request', 1500) };
$('useAnswer').onclick = () => { try { make.useAnswer($('answer').value); $('answer').value = '' } catch (e) { $('busyS').textContent = e.refused ? say(e) : "I couldn't read that answer. Copy all of it, from the first { to the last }." } };

async function resume(id) {
  try {
    const l = await load('lessons', id); docs = await loadDocs(l.meta.docs);
    l.meta.opened = Date.now(); if (l.meta.done >= .99) l.idx = l.pos = 0; play(l); if (l.request) write(l.request, null, l);   // it was left before it was finished
  } catch (e) { goHome(say(e)) }
}
let lastSave = Promise.resolve();
function keepPlace() {
  if (!lesson || !main) return; const all = startOf(main, main.length.length);
  Object.assign(lesson, { idx: main.idx, pos: main.pos }); lesson.meta.done = Math.max(0, Math.min(lesson.meta.making ? .98 : 1, (startOf(main, main.idx) + main.pos + 1) / all)); lesson.meta.left = Math.round((all - startOf(main, main.idx) - main.pos) / 60);
  lastSave = store('lessons', lesson).catch(e => $('askS').textContent = 'Could not save your place: ' + say(e));
}

// ---- Original beside the lesson ----
function showOriginal() {
  $('orig').replaceChildren(); $('aside').scrollTop = 0;
  const seen = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; seen.unobserve(e.target); const { doc, i } = e.target.dataset; call('page', { doc, i: +i }).then(b => e.target.src = 'data:image/jpeg;base64,' + b) }), { root: $('aside'), rootMargin: '800px' });
  for (const d of docs) {
    if (docs.length > 1) el('h3', d.title, $('orig')); if (!d.pages) { const t = el('div', null, $('orig')); t.className = 'text'; t.textContent = d.text }
    for (let i = 0; i < d.pages; i++) { const m = el('img', null, $('orig')); m.dataset.doc = d.id; m.dataset.i = i; m.alt = 'Page ' + (i + 1); seen.observe(m) }
  }
}
let beside = '';   // '', 'orig' or 'script'
function setBeside(what) {
  beside = what === 'script' && !track?.staged ? '' : what; $('aside').hidden = !beside; $('orig').hidden = beside !== 'orig'; $('tO').ariaPressed = beside === 'orig'; $('tS').ariaPressed = beside === 'script';
  placeScript();
}
const script = el('div'); script.className = 'script';
function placeScript() { const home = track?.staged ? $('aside') : $('lesson'); if (script.parentNode !== home) home.append(script); script.hidden = !!track?.staged && beside !== 'script'; $('tS').hidden = !track?.staged }
$('tO').onclick = () => setBeside(beside === 'orig' ? '' : 'orig'); $('tS').onclick = () => { setBeside(beside === 'script' ? '' : 'script'); if (track) follow() };

// ---- Player: each beat is its own clip, made just ahead of when it is needed ----
// track: { scenes, staged (has pictures), beats, length, clips, idx, pos }
let main = null, track = null, playing = false, move = 0, drawn, waiting = false;   // waiting: played everything made so far
const guess = b => b.say.length / 14 + .3, GAP = .3;
const HINDI = /[\u0900-\u097f]/;
const makeTrack = (scenes, staged, two, beats = flatten(scenes, two)) => ({ scenes, staged, beats, hindi: beats.filter(b => HINDI.test(b.say)).length > beats.length / 2, clips: [], length: beats.map(guess), idx: 0, pos: 0 });
const voiceOf = (t, b) => { const v = t.hindi || HINDI.test(b.say) ? hindiVoice() : voiceChoice(); return b.who === 'B' ? secondVoice(v) : v };
const startOf = (t, i) => t.length.slice(0, i).reduce((a, b) => a + b, 0);
function clip(t, i) {
  return t.clips[i] ||= call('say', { text: t.beats[i].say, voice: voiceOf(t, t.beats[i]) }).then(b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    t.length[i] = (bytes.length - 44) / new DataView(bytes.buffer).getUint32(28, true) + GAP;   // from the WAV header
    return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  }).catch(e => { t.clips[i] = undefined; throw e });
}
async function prepareNext(t, i) {
  t.clips.forEach((c, k) => { if (c && Math.abs(k - i) > 60) { c.then(URL.revokeObjectURL, () => {}); t.clips[k] = undefined } });   // keeps long books out of memory
  for (let k = i + 1; k <= i + 5 && k < t.beats.length; k++) { if (t !== track || t.idx !== i) return; await clip(t, k).catch(() => {}) }
}
async function go(i, pos = 0) {
  const t = track, mine = ++move; au.pause(); t.idx = i; t.pos = pos; draw(); update(); if (t === main) keepPlace();
  let url; showPlay(playing ? 'load' : 'play');
  const slow = setTimeout(() => mine === move && ($('time').textContent = "Getting the voice ready. The first time takes a few minutes."), 4000);
  try { url = await clip(t, i) } catch {
    if (mine !== move) return;
    $('time').textContent = "Skipped a part I couldn't read aloud"; if (playing && i + 1 < t.beats.length) return setTimeout(() => mine === move && go(i + 1), 1500); playing = false; showPlay('play'); return;
  } finally { clearTimeout(slow) }
  if (mine !== move) return;
  au.src = url; au.defaultPlaybackRate = au.playbackRate = +$('rate').value;
  au.onloadedmetadata = () => { if (mine !== move) return; au.currentTime = Math.min(pos, Math.max(0, au.duration - .05)); if (playing) au.play(); update() };
  prepareNext(t, i);
}
au.onended = () => { const mine = move; setTimeout(() => {
  if (mine !== move || !playing) return; if (track.idx + 1 < track.beats.length) return go(track.idx + 1);
  if (track === main && lesson.meta.making) { waiting = true; return update() } finished();
}, GAP * 1000 / au.playbackRate) };
function finished() {
  playing = false; update(); if (track !== main) return $('askS').textContent = 'Did that help? Ask again, or go back to the lesson.';
  keepPlace(); if (queueOn && queue.length) return lastSave.then(() => { stopAudio(); playQueued(queue[0]) });
  if (lesson.made?.quiz?.length) tab('quiz');
}
au.ontimeupdate = () => { if (track && !au.seeking) { track.pos = au.currentTime; update(); light() } };
const clockText = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const showPlay = s => { $('play').dataset.s = s; $('play').ariaLabel = $('play').title = { play: 'Play', pause: 'Pause', load: 'Loading' }[s] };
function update() {
  if (!track) return; const now = startOf(track, track.idx) + track.pos, all = startOf(track, track.length.length), more = track === main && lesson.meta.making ? '+' : '';
  $('seek').max = all; $('seek').value = now; $('seek').ariaValueText = clockText(now) + ' of ' + clockText(all); $('time').textContent = waiting ? 'The next part is coming…' : clockText(now); $('all').textContent = clockText(all) + more; showPlay(playing ? 'pause' : 'play');
  // One segment for each part, as wide as the part is long.
  const segs = $('segs').children, one = segs.length < 2, size = Array(segs.length).fill(0); track.beats.forEach((b, i) => size[one ? 0 : b.scene] += track.length[i]);
  let from = 0; size.forEach((n, i) => { segs[i].style.flexGrow = n; segs[i].firstChild.style.width = Math.max(0, Math.min(1, (now - from) / n)) * 100 + '%'; from += n });
  if (navigator.mediaSession) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}
function seekTo(s) { let i = 0; s = Math.max(0, s); while (i < track.beats.length - 1 && s >= track.length[i]) s -= track.length[i++]; if (i === track.idx && au.readyState && au.src) { au.currentTime = track.pos = Math.min(s, au.duration || s); update() } else go(i, s) }
function toggle() { if (playing) { playing = waiting = false; au.pause(); update(); if (track === main) keepPlace() } else { tab('lesson'); playing = true; const last = track.idx === track.beats.length - 1 && au.ended; last && track === main && lesson.meta.making ? (waiting = true, update()) : last ? go(0) : go(track.idx, track.pos) } }
function stopAudio() { move++; playing = waiting = false; $('live').replaceChildren(); call('stopListening'); au.pause(); track = main = null }
const goScene = n => { waiting = false; const i = track.beats.findIndex(b => b.scene >= n); tab('lesson'); go(i < 0 ? track.beats.length - 1 : i) };
$('play').onclick = toggle; $('seek').oninput = e => seekTo(+e.target.value);
$('prev').onclick = () => { const b = track.beats[track.idx]; goScene(b.n > 0 || track.pos > 3 ? b.scene : Math.max(0, b.scene - 1)) }; $('next').onclick = () => goScene(track.beats[track.idx].scene + 1);
$('rate').value = localStorage.rate || 1; $('rate').onchange = () => au.defaultPlaybackRate = au.playbackRate = +(localStorage.rate = $('rate').value);
const skip = s => seekTo(startOf(track, track.idx) + track.pos + s);
document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => skip(+b.dataset.s));
addEventListener('keydown', e => {
  const act = { Space: toggle, ArrowLeft: () => skip(-10), ArrowRight: () => skip(10) }[e.code];
  if (act && track && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)) { e.preventDefault(); act() }
});
// The play, pause and skip buttons on headphones and the keyboard, even from another app.
for (const [key, act] of Object.entries({ play: () => playing || toggle(), pause: () => playing && toggle(), previoustrack: () => $('prev').hidden ? skip(-20) : $('prev').click(), nexttrack: () => $('next').hidden ? skip(20) : $('next').click(), seekbackward: () => skip(-10), seekforward: () => skip(10) })) navigator.mediaSession?.setActionHandler(key, () => { if (track) act() });
$('miniB').onclick = () => setMini(!mini);

let saving = false;
$('tA').onclick = async () => {
  if (saving) return call('stopAudio'); saving = true; const t = main, l = lesson;
  $('tA').classList.add('busy'); window.recording = part => $('tAT').textContent = 'Saving ' + Math.floor(part * 100) + '%. Stop';
  try { if (await call('saveAudio', { name: l.meta.title, gap: GAP, parts: t.beats.map(b => ({ text: b.say, voice: voiceOf(t, b) })) })) status('Saved the audio file.') } catch (e) { status(say(e)) } finally { saving = false; $('tA').classList.remove('busy'); $('tAT').textContent = 'Save audio' }
};

function draw() {
  const b = track.beats[track.idx], s = track.scenes[b.scene]; $('scene').textContent = onScreen(s.title || ''); split($('cap'), b);
  if (track.staged && drawn !== s) { $('stage').replaceChildren(picture(s, docs)); drawn = s; $('stage').offsetWidth }
  $('stage').querySelectorAll('[data-at]').forEach(e => { e.classList.toggle('off', e.dataset.at > b.n); e.classList.toggle('now', +e.dataset.at === b.n) });
  const old = script.querySelector('.now'), now = script.querySelector(`[data-i="${track.idx}"]`); if (old) { old.classList.remove('now'); old.textContent = old.textContent } if (now) { now.classList.add('now'); split(now, b) } light(); follow();
}
// Follow along: the sentence being spoken is lit, on screen and in the transcript.
function split(p, b) { p.dataset.who = b.who || ''; p.replaceChildren(...sentences(onScreen(b.say)).map(s => { const e = document.createElement('span'); e.textContent = s; return e })) }
function light() {
  const n = spokenAt([...$('cap').children].map(e => e.textContent), track.pos / Math.max(.1, track.length[track.idx] - GAP));
  for (const p of [$('cap'), script.querySelector('.now')]) [...p?.children || []].forEach((e, i, all) => e.classList.toggle('lit', i === n && all.length > 1));
}
function follow() { const p = script.querySelector('.now'), box = script.parentNode === $('aside') ? $('aside') : script; if (p) box.scrollTo({ top: p.offsetTop - box.clientHeight / 3 }) }
function use(t) {
  track = t; drawn = undefined; waiting = false; outline(); setBeside(beside); go(t.idx, t.pos);
}
/// The bar of parts and the transcript.
function outline() {
  const t = track, many = t.scenes.length > 1;
  $('stage').hidden = $('cap').hidden = !t.staged; $('scene').hidden = !t.staged; $('prev').hidden = $('next').hidden = !many;
  $('segs').replaceChildren(...Array.from({ length: t.scenes.length > 40 ? 1 : t.scenes.length }, () => { const e = el('span'); el('i', null, e); return e }));   // a whole book gets one plain bar
  script.replaceChildren(); t.beats.forEach((b, i) => { if (many && t.beats[i - 1]?.scene !== b.scene) el('h3', t.scenes[b.scene].title, script); const p = el('p', b.say, script); p.dataset.i = i; p.dataset.who = b.who || ''; p.onclick = () => { waiting = false; go(i) } });
}
function play(l, start = true) {
  clearInterval(clock); lesson = l; const m = l.made; screen('player'); status(''); if (starting) { queue = queue.filter(q => q !== starting); starting = null; keepQueue() } $('title').textContent = l.meta.title; $('ask').hidden = true; $('askS').textContent = '';
  $('tL').textContent = NAMES[l.meta.mode]; $('tQ').hidden = !m?.quiz?.length; $('tA').disabled = !!l.meta.making; showOriginal();
  if (navigator.mediaSession) navigator.mediaSession.metadata = new MediaMetadata({ title: l.meta.title, artist: APP });
  main = m ? makeTrack(m.scenes, l.meta.mode === 'teach', l.meta.two) : makeTrack(readingScenes(docs), false);
  main.idx = Math.min(l.idx, main.beats.length - 1); main.pos = l.pos; quiz(); notes(); tab('lesson'); playing = start; use(main);
}

// ---- Ask the AI ----
let asking = 0, chat = '';   // chat: the question under way
let hush;
function heard(text) { if ($('mic').ariaPressed !== 'true') return; $('q').value = text; clearTimeout(hush); hush = setTimeout(() => { listen(false); $('ask').querySelector('form').requestSubmit() }, 2000) }   // two quiet seconds end the question
async function listen(on) {
  clearTimeout(hush); $('mic').ariaPressed = String(on); $('micT').textContent = on ? 'Listening…' : 'Speak';
  if (!on) return call('stopListening'); $('q').value = ''; $('askS').textContent = 'Say your question. I send it when you stop talking.';
  try { await call('listen', { language: lesson.meta.lang && lesson.meta.lang !== 'en' ? 'hi-IN' : 'en-IN' }) } catch (e) { listen(false); $('askS').textContent = say(e) }
}
$('mic').onclick = () => listen($('mic').ariaPressed !== 'true');
$('askB').onclick = () => { if (mini) setMini(false); playing = waiting = false; au.pause(); update(); tab('lesson'); $('ask').hidden = false; $('askS').textContent = ''; $('q').value = ''; $('q').focus() };
$('ask').querySelector('form').onsubmit = async e => {
  e.preventDefault(); if ($('mic').ariaPressed === 'true') listen(false); const question = $('q').value.trim(); if (!question) return;
  const mine = ++asking, l = lesson, b = track.beats[track.idx], v = track.scenes[b.scene].visual, T = defaults.teach;
  const about = context => fill(defaults.ask, { QUESTION: question, LAST_BEATS: track.beats.slice(Math.max(0, track.idx - 3), track.idx + 1).map(x => x.say).join(' '), CURRENT_VISUAL_ALT: v?.alt || 'Only the words', PREVIOUS_ANSWERS: l.asks.map(a => a.question + ' -> ' + flatten(a.scenes).map(x => x.say).join(' ')).join('\n') || 'None', CONTEXT: (LANGS[l.meta.lang] ? '- ' + LANGS[l.meta.lang] + '\n' : '') + context });
  const rules = '\n<rules>\n' + fill(T.slice(T.indexOf('## Speech'), T.indexOf("## If you can't")), { ICONS: Object.keys(ICONS).join(' ') }) + '</rules>\n';
  const shown = v?.kind === 'page' && docs[(v.doc || 1) - 1] ? [{ doc: docs[(v.doc || 1) - 1].id, i: v.page - 1, label: 'The page on screen:' }] : docs.filter(isPicture).map(d => ({ doc: d.id, i: 0, label: d.title }));
  const send = (session, resume) => call('ask', { ai: aiChoice(), session, resume, name: l.meta.title, project: l.meta.projectName, pages: resume ? [] : shown,
    prompt: about(rules + (resume ? '' : '\n<lesson>' + (l.made ? JSON.stringify(l.made.scenes, (k, x) => k === 'svg' ? undefined : x) : 'None. The app reads the material aloud word for word.') + '</lesson>\n<source>\n' + docs.map(d => d.text).join('\n\n').slice(0, MAX_CHARS) + '\n</source>')) });
  $('send').disabled = true; $('askS').textContent = aiName() + ' is thinking of another way to explain it. About 20 to 40 seconds.';
  try {
    let answer, session = (l.meta.ai || 'claude') === S.ai ? l.meta.session : '';   // a chat belongs to the AI that started it
    const ask = async (id, resume) => { chat = id; const r = await send(id, resume); session = r.session; return parseAnswer(r.text) };
    // The same chat continues, so the AI remembers the material. If that chat is gone, start a new one with everything in it.
    if (session) try { answer = await ask(session, true) } catch (x) { if (mine !== asking) return; if (x.refused) throw x; session = '' }
    if (!session) answer = await ask(newId(), false)
    if (mine !== asking) return;
    const t = makeTrack(answer.scenes, true); l.meta.session = session; l.meta.ai = S.ai; l.asks.push({ question, scenes: answer.scenes, note: answer.note }); store('lessons', l); notes(); $('askS').textContent = ''; playing = true; use(t);
  } catch (x) { if (mine === asking) $('askS').textContent = say(x) } finally { if (mine === asking) $('send').disabled = false }
};
$('back').onclick = () => { asking++; $('send').disabled = false; listen(false); if (chat) call('cancel', { session: chat }); $('ask').hidden = true; if (track === main) return toggle(); playing = true; use(main) };

// ---- Quiz ----
function tab(n) { for (const [id, b] of [['lesson', 'tL'], ['quiz', 'tQ'], ['notes', 'tN']]) { $(id).hidden = id !== n; $(b).ariaPressed = id === n } $('notes').parentNode.scrollTop = 0 }
$('tL').onclick = () => { tab('lesson'); follow() }; $('tQ').onclick = () => tab('quiz'); $('tN').onclick = () => tab('notes');
/// One question. Calls `answered(good)` once.
function card(parent, q, answered) {
  const c = el('div', null, parent), order = q.options.map((text, i) => ({ text, good: i === 0, at: Math.random() })).sort((a, b) => a.at - b.at); c.className = 'card'; el('p', q.q, c);
  const buttons = order.map(o => { const b = el('button', o.text, c); b.className = 'opt'; b.onclick = () => {
    buttons.forEach((x, i) => { x.disabled = true; if (order[i].good) { x.classList.add('right'); x.prepend(ui('check')) } }); if (!o.good) { b.classList.add('wrong'); b.prepend(ui('x')) }
    el('p', (o.good ? 'Yes. ' : 'Not quite. ') + (q.why || ''), c).className = 'why'; answered(o.good);
  }; return b });
  return c;
}
// Questions answered wrong come back on the start screen some days later.
let missed = JSON.parse(localStorage.missed || '[]');
const keepMissed = () => localStorage.missed = JSON.stringify(missed), dueNow = () => missed.filter(q => q.due <= Date.now());
function showAgain() { const n = dueNow().length; $('again').hidden = !n; $('again').textContent = n === 1 ? 'Try 1 question you missed before' : 'Try ' + n + ' questions you missed before' }
$('again').onclick = () => {
  screen('review'); const R = $('review'); R.replaceChildren(); el('h1', 'Try these again', R); el('p', 'You missed these before. Get one right and it comes back later, until you know it.', R).className = 'hint';
  for (const q of dueNow()) { const c = card(R, q, good => { const next = reviewNext(q, good, Date.now()); missed = missed.filter(x => x !== q); if (next) missed.push(next); keepMissed() }); const f = el('div', 'From ' + q.from); f.className = 'hint'; c.prepend(f) }
};
function quiz() {
  const Q = $('quiz'), list = (lesson.made?.quiz || []).filter(q => q.q && q.options?.length > 1); Q.replaceChildren(); el('h2', 'Check yourself', Q);
  const score = el('p', '', Q); let right = 0, done = 0;
  for (const q of list) card(Q, q, good => {
    right += good; done++; score.textContent = right + ' of ' + done + ' right' + (done === list.length ? '. All done.' : '');
    if (!good && !missed.some(x => x.q === q.q)) { missed.push(reviewNext({ q: q.q, options: q.options, why: q.why, lesson: lesson.meta.id, from: lesson.meta.title }, false, Date.now())); keepMissed() }
  });
  const again = el('button', 'Try the quiz again', Q); again.onclick = quiz;
}

// ---- Notes ----
function notes() {
  const N = $('notes'), n = lesson.made?.notes; N.replaceChildren();
  const list = (h, a) => { if (!a?.length) return; el('h3', h, N); const u = el('ul', null, N); a.forEach(x => el('li', x, u)) };
  el('h2', lesson.meta.title, N);
  if (n) {
    el('p', n.big_idea, N); const F = el('div', null, N); F.id = 'figs';
    if (lesson.meta.mode === 'teach') (n.figures || []).slice(0, 2).forEach(i => { const s = lesson.made.scenes[i - 1]; if (s) { const f = el('div', null, F); f.className = 'fig'; f.append(picture(s, docs)) } });
    (n.groups || []).forEach(g => list(g.name, g.points));
    if (n.table?.rows?.length) { el('h3', n.table.caption, N); const t = el('table', null, N); const row = (r, c) => { const tr = el('tr', null, t); r.forEach(x => el(c, x, tr)) }; row(n.table.columns || [], 'th'); n.table.rows.forEach(r => row(r, 'td')) }
    list('Be careful', n.cautions);
  } else el('p', lesson.made ? 'The notes come with the last part.' : 'Teach me and Summarize make one-page notes. Read aloud only reads.', N);
  list('Your questions', lesson.asks.map(a => a.question + ' ' + (a.note || '')));
  const r = el('div', null, N); r.className = 'row'; const add = (text, f) => el('button', text, r).onclick = f;
  if (n) add('Download as PDF', () => call('savePDF', { name: lesson.meta.title }).catch(e => el('p', say(e), N).className = 'err'));
  for (const k of ['teach', 'summarize']) if (k !== lesson.meta.mode) add(k === 'teach' ? 'Teach me this' : 'Summarize this', () => { keepPlace(); stopAudio(); project = lesson.meta.project ? { meta: { id: lesson.meta.project, name: lesson.meta.projectName, docs: [] } } : null; make(k, docs).then(() => project && openProjectQuietly(project.meta.id)) });
}
async function openProjectQuietly(id) { try { project = await load('projects', id) } catch { project = null } }

// ---- Things sent from other apps ----
async function arrived() {   // only fills the box; the user presses Start
  const items = await call('inbox'); if (!items.length) return; if (!$('welcome').hidden) localStorage.welcomed = 1;
  if ($('home').hidden) { const making = lesson?.meta.making && main; goHome(making ? 'I kept your place. Open the unfinished lesson below to carry on.' : '', true) } naming(false);
  $('input').value = [$('input').value.trim(), ...items].filter(Boolean).join('\n'); $('input').focus();
}
async function readScreen() {
  let mine; try {
    const picture = await call('grab'); if (!picture) return;
    goHome(); project = null; mine = ++job; busy('Reading your screen…', 'Finding the words.');
    const d = await call('open', { name: 'Screen, ' + new Date().toLocaleString('en', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), data: picture, eyes: eyesChoice() }); if (mine === job) make('reading', [d]);
  } catch (e) { if (!mine || mine === job) goHome(say(e)) }
}
$('grab').onclick = readScreen;
async function checkUpdate(always) {
  if (!always && Date.now() - (localStorage.checked || 0) < 864e5) return; const v = await call('update'); localStorage.checked = Date.now();
  if (newer(v.latest, v.here)) { $('update').hidden = false; $('update').replaceChildren(); el('span', 'Version ' + v.latest + ' is out. ', $('update')); el('button', 'Get it', $('update')).onclick = () => call('website', { id: 'update' }) } return v;
}


// ---- Self-test, used only by `TeachMe --check` ----
async function selfCheck(kind, input, data) {
  if (kind === 'settings') { $('tG').click(); await pause(6000); return $('settings').innerText }
  await ready; localStorage.welcomed = 1; screen('home'); if (kind === 'show') { await resume(input); if (!main) return 'STOPPED: ' + $('homeErr').textContent; playing = false; au.pause(); return 'reopened at ' + main.idx }
  if (kind !== 'project') setMode(kind);
  if (kind === 'project') {   // project with two sources, a lesson, a question, back to the lesson, then reopened from history
    const wait = async f => { for (let i = 0; !f(); i++) { if (i > 1500 || !$('manual').hidden) throw new Error('stuck: ' + $('busyS').textContent + $('homeErr').textContent + $('askS').textContent); await new Promise(r => setTimeout(r, 200)) } }, steps = [];
    try {
      const sources = input.split('|'); $('addP').click(); $('pname').value = 'Test project'; $('pform').requestSubmit(); await wait(() => project && !$('form').hidden);
      for (const s of sources) { const n = project.meta.docs.length; $('input').value = s; $('addD').click(); await wait(() => $('docs').children.length > n || ($('homeErr').textContent && $('homeErr').textContent !== 'Adding…')) }
      steps.push('items ' + project.meta.docs.map(d => d.title).join(' + ')); setMode('teach'); $('time0').value = 0; $('extra').value = 'Only two scenes, under one minute.'; $('start').click(); await wait(() => main);
      steps.push('scenes ' + main.scenes.length); go(1); playing = false; await wait(() => au.readyState > 1); $('askB').click(); $('q').value = 'Why does that happen?'; const chat = lesson.meta.session; $('ask').querySelector('form').requestSubmit(); await wait(() => track !== main || $('askS').textContent && !/thinking/.test($('askS').textContent));
      steps.push('answer pictures ' + track.scenes.map(s => s.visual?.kind), 'same chat ' + (chat === lesson.meta.session)); $('back').click(); playing = false; steps.push('back at ' + main.idx); const id = lesson.meta.id; goHome(); await lastSave; await new Promise(r => setTimeout(r, 500));
      steps.push('history ' + $('history').innerText.replace(/\n/g, ' ')); await openProject(null); $('history').querySelector('button').click(); await wait(() => main); playing = false; au.pause(); $('extra').value = localStorage.extra || ''; $('time0').value = localStorage.time || 2; steps.push('reopened at ' + main.idx + ', questions ' + lesson.asks.length + ', same lesson ' + (id === lesson.meta.id));
      const p = (await call('list', { kind: 'projects' }))[0], before = (await call('list', { kind: 'docs' })).length; const old = lesson.meta; goHome(); await lastSave; await remove('lessons', old); const mid = (await call('list', { kind: 'docs' })).length; await remove('projects', p); steps.push('material ' + [before, mid, (await call('list', { kind: 'docs' })).length]);
    } catch (e) { steps.push('FAILED ' + say(e)) } return steps.join('\n');
  }
  if (data) setFiles([new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], input.split('/').pop())]); else $('input').value = input;
  const begun = Date.now(); $('start').click(); while ($('home').hidden && !main && $('manual').hidden) await new Promise(r => setTimeout(r, 200));
  if (!main) return 'STOPPED: ' + ($('homeErr').textContent || $('busyS').textContent);
  const heardAfter = Math.round((Date.now() - begun) / 1000); while (lesson.meta.making && !$('live').querySelector('button')) await pause(300);
  playing = false; au.pause(); update(); await lastSave;
  return JSON.stringify({ heardAfter, problem: $('live').textContent, minutes: +(startOf(main, main.length.length) / 60).toFixed(1), kinds: main.scenes.map(s => s.visual?.kind), saved: (await call('list', { kind: 'lessons' })).length, lesson: lesson.made && { ...lesson.made } });
}
async function selfShow(n) {
  if (!$('settings').hidden) { $('settings').scrollTop = n * 560; return n < 4 }
  const all = main?.scenes.length || 0;
  if (n < all && main.staged) { const i = main.beats.findLastIndex(b => b.scene === n); main.idx = i; draw(); return true }
  const extra = n - (main?.staged ? all : 0); if (extra === 0) { tab(lesson?.made?.quiz ? 'quiz' : 'lesson'); return !!main } if (extra === 1) { screen('home'); await showLibrary(); return true } if (extra === 2 && main) { screen('player'); tab('notes'); return true } return false;
}
