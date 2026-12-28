const $ = i => document.getElementById(i), au = $('au'), root = document.documentElement;
function el(t, s, p) { const e = document.createElement(t); if (s != null) e.textContent = onScreen(String(s)); if (p) p.append(e); return e }
const call = (op, args = {}) => webkit.messageHandlers.app.postMessage({ op, ...args });
const say = e => String(e?.message || e);

// What the user chose in Settings; settings.js draws the screen.
const S = Object.assign({ ai: 'claude', model: { claude: 'opus', chatgpt: '' }, voice: 'kokoro', speaker: { kokoro: 'af_bella' }, reader: 'defuddle', added: [] }, JSON.parse(localStorage.settings || '{}'));   // added: { kind: ai|voice|reader, where: claude|chatgpt|local, address, model, speaker, name }

// ---- Look ----
const setTheme = t => { root.dataset.theme = t; $('tD').textContent = t === 'dark' ? 'Light mode' : 'Dark mode' };
setTheme(localStorage.theme || 'dark');
$('tD').onclick = () => { localStorage.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; setTheme(localStorage.theme) };

const APP = document.title;
function screen(name) {
  $('home').hidden = name !== 'home'; $('busy').hidden = name !== 'busy'; $('settings').hidden = name !== 'settings'; $('tG').hidden = name === 'settings';
  document.querySelector('main').hidden = document.querySelector('footer').hidden = name !== 'player';
  for (const b of ['tL', 'tQ', 'tN', 'tS', 'tO']) $(b).hidden = name !== 'player';
  $('tNew').hidden = name === 'home'; if (name === 'home') { $('title').textContent = APP; showTime() }
}

// ---- Start screen ----
const TIMES = [3, 5, 10, 15, 20, 0];   // minutes; 0 is "Take your time"
const minutesText = m => m <= 1 ? 'a minute' : m + ' minutes';
// Measured: Claude needs about 33 seconds for each minute of teaching and 10 for a summary; ChatGPT about half.
const prepTime = (minutes, kind) => minutesText(Math.max(1, Math.round(minutes * (kind === 'teach' ? 33 : 10) * (S.ai === 'chatgpt' ? .5 : 1) / 60)));
const timeStops = TIMES.map((m, i) => { const b = el('button', m ? m + ' min' : 'Take your time', $('stops')); b.type = 'button'; b.tabIndex = -1; b.onclick = () => { $('time0').value = i; $('time0').oninput() }; return b });
function showTime() {
  const i = +$('time0').value, m = TIMES[i]; timeStops.forEach((b, k) => b.className = k === i ? 'on' : ''); $('time0').setAttribute('aria-valuetext', m ? m + ' minutes' : 'Take your time');
  $('timeHint').textContent = m ? `About ${m} minutes to listen, less if there isn't much to cover. Ready in about ${prepTime(m, mode)}.` : `No rush: everything important, with more examples. Up to 30 minutes, ready in up to ${prepTime(30, mode)}.`;
}
$('time0').value = localStorage.time || 2;
$('time0').oninput = () => { localStorage.time = $('time0').value; showTime() };
const NAMES = { teach: 'Teaching', summarize: 'Summarize', reading: 'Reading' };
let mode, files = [], defaults = {}, job = 0, project = null;   // project: { meta: { id, name, docs: [doc info] } }
const promptKey = () => 'prompt-' + mode;
function setMode(m) {
  mode = m; for (const k in NAMES) $('m-' + k).ariaPressed = k === m;
  $('claude').hidden = m === 'reading'; $('promptT').textContent = 'Edit the ' + NAMES[m].toLowerCase() + ' prompt'; $('prompt').value = localStorage[promptKey()] || defaults[m] || ''; showTime();
}
for (const k in NAMES) $('m-' + k).onclick = () => setMode(localStorage.mode = k);
setMode(localStorage.mode in NAMES ? localStorage.mode : 'teach');
$('extra').value = localStorage.extra || ''; $('extra').onchange = () => localStorage.extra = $('extra').value;
const ready = call('prompts').then(([teach, summarize, ask]) => { defaults = { teach, summarize, ask }; setMode(mode) });
$('prompt').onchange = () => { if ($('prompt').value === defaults[mode]) localStorage.removeItem(promptKey()); else localStorage[promptKey()] = $('prompt').value };
$('reset').onclick = () => { localStorage.removeItem(promptKey()); $('prompt').value = defaults[mode] };

const setFiles = f => { files = [...f]; $('file').textContent = files.length ? files.map(x => x.name).join(', ') : 'PDF, photo, Word or text'; $('homeErr').textContent = '' };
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
function goHome(error = '') { job++; clearInterval(clock); keepPlace(); stopAudio(); call('cancel'); screen('home'); $('homeErr').textContent = error; showLibrary() }
$('tNew').onclick = $('stop').onclick = () => goHome();

// ---- Library: material, lessons and projects are files in the app's own folder ----
const store = (kind, x) => call('save', { kind, id: x.meta.id, json: JSON.stringify(x) });
const load = async (kind, id) => JSON.parse(await call('load', { kind, id }));
const newId = () => crypto.randomUUID();
const saved = d => ({ id: d.id, title: d.title, pages: d.pages, words: d.words });

function entry(parent, title, hint, open, remove, on) {
  const r = el('div', null, parent), b = el('button', null, r); r.className = 'item' + (on ? ' on' : ''); el('b', title, b); if (hint) { const s = el('span', hint, b); s.className = 'hint' } b.onclick = open;
  const x = el('button', '✕', r); x.className = 'x'; x.title = 'Move to the Bin'; x.setAttribute('aria-label', 'Move ' + title + ' to the Bin'); x.onclick = remove; return r;
}
async function showLibrary() {
  const [projects, lessons] = await Promise.all([call('list', { kind: 'projects' }), call('list', { kind: 'lessons' })]);
  const mine = project?.meta.id, P = $('projects'), H = $('history'); P.replaceChildren(); H.replaceChildren();
  projects.sort((a, b) => a.name.localeCompare(b.name)).forEach(p => entry(P, p.name, p.docs.length + (p.docs.length === 1 ? ' item' : ' items'), () => openProject(p.id), () => remove('projects', p), p.id === mine));
  if (!projects.length) el('p', 'Keep files for one subject together.', P).className = 'hint';
  const shown = lessons.filter(l => !mine || l.project === mine).sort((a, b) => b.opened - a.opened);
  $('histT').textContent = project ? 'History of this project' : 'History';
  shown.forEach(l => entry(H, l.title, [NAMES[l.mode], l.done >= .99 ? 'finished' : Math.round(l.done * 100) + '%', new Date(l.opened).toLocaleDateString('en', { day: 'numeric', month: 'short' })].join(' · '), () => resume(l.id), () => remove('lessons', l)));
  if (!shown.length) el('p', 'Everything you make is saved here.', H).className = 'hint';
  $('homeT').textContent = project ? project.meta.name : 'What would you like to learn?';
  $('input').placeholder = project ? 'Add a link or text to this project, or drop files here' : 'Paste a link or any text, or drop files here';
  $('addD').hidden = !project; $('docs').hidden = !project?.meta.docs.length; $('docs').replaceChildren();
  project?.meta.docs.forEach(d => {
    const r = el('div', null, $('docs')), l = el('label', null, r), c = el('input', null, l), x = el('button', '✕', r); r.className = 'item'; c.type = 'checkbox'; c.checked = !project.off?.has(d.id);
    c.onchange = () => { project.off ??= new Set(); c.checked ? project.off.delete(d.id) : project.off.add(d.id) };
    el('span', d.title, l); el('span', d.words.toLocaleString('en') + ' words', l).className = 'hint'; x.className = 'x'; x.title = 'Remove from project'; x.setAttribute('aria-label', 'Remove ' + d.title);
    x.onclick = async () => { project.meta.docs = project.meta.docs.filter(o => o !== d); await store('projects', project); await tidy([d.id]); showLibrary() };
  });
}
async function remove(kind, meta) {
  await call('delete', { kind, id: meta.id }); if (project?.meta.id === meta.id) project = null;
  await tidy(meta.docs.map(d => d.id || d)); showLibrary();
}
// Material goes to the Bin once nothing uses it any more.
async function tidy(ids) {
  const used = new Set((await Promise.all(['projects', 'lessons'].map(kind => call('list', { kind })))).flat().flatMap(m => m.docs.map(d => d.id || d)));
  for (const id of ids) if (!used.has(id)) await call('delete', { kind: 'docs', id });
}
function naming(on) { $('pform').hidden = !on; $('form').hidden = on; if (on) { $('homeT').textContent = 'New project'; $('pname').value = ''; $('pname').focus() } }
async function openProject(id) { naming(false); project = id ? await load('projects', id) : null; $('homeErr').textContent = ''; await showLibrary() }
$('newB').onclick = () => openProject(null);
$('addP').onclick = () => naming(true); $('pcancel').onclick = () => { naming(false); showLibrary() };
$('pform').onsubmit = async e => { e.preventDefault(); const name = $('pname').value.trim(); if (!name) return; const p = { meta: { id: newId(), name, docs: [] } }; await store('projects', p); openProject(p.meta.id) };

/// Opens everything typed, pasted or chosen, and saves it. Returns the full material plus any words typed next to a link.
async function takeInput(isMine) {
  const typed = $('input').value.trim(), { links, text, wish } = readInput(typed), found = [];
  const jobs = [...files.map(f => async () => ({ name: f.name, data: await base64(f) })), ...links.map(url => async () => ({ url })), ...(text ? [async () => ({ text })] : [])];
  try { for (const j of jobs) { found.push(await call('open', { ...await j(), reader: readerChoice() })); if (!isMine()) throw new Error('Cancelled') } } catch (e) { await tidy(found.map(d => d.id)); throw e }
  if (project && found.length) { project.meta.docs.push(...found.map(saved)); await store('projects', project) }
  $('input').value = ''; setFiles([]); return { found, wish };
}
$('addD').onclick = async () => {
  if (!files.length && !$('input').value.trim()) { $('homeErr').textContent = 'Add a link, some text or a file first.'; return }
  const mine = ++job; $('homeErr').textContent = 'Adding…'; $('addD').disabled = true;
  try { await takeInput(() => mine === job); $('homeErr').textContent = ''; showLibrary() } catch (e) { if (mine === job) $('homeErr').textContent = say(e) } finally { $('addD').disabled = false }
};
$('start').onclick = async () => {
  const typed = $('input').value.trim(), mine = ++job, kept = project ? project.meta.docs.filter(d => !project.off?.has(d.id)) : [];
  if (!files.length && !typed && !kept.length) { $('homeErr').textContent = 'Add a link, some text or a file first.'; return }
  busy('Opening it…', 'Getting the text.');
  try {
    const { found, wish } = await takeInput(() => mine === job);
    const old = await Promise.all(kept.map(d => load('docs', d.id)));
    if (mine !== job) return;
    make(mode, [...old.map(d => ({ ...d.meta, text: d.text })), ...found], wish);
  } catch (e) { if (mine === job) goHome(say(e)) }
};

// ---- Making a lesson, summary or reading ----
// lesson: { meta: { id, title, mode, docs: [ids], project, projectName, session, opened, done }, made, asks, idx, pos }
let docs = [], lesson = null, request = '', wanted = null;
const isPicture = d => d.pages === 1 && d.words < 5;
async function make(kind, material, wish = '') {
  docs = material; wanted = { kind, material, wish }; const mine = ++job;
  const text = docs.map(d => d.text).join('\n\n'), words = wordCount(text);
  const fresh = made => ({ meta: { id: newId(), title: made?.title || docs[0].title + (docs.length > 1 ? ' and more' : ''), mode: kind, docs: docs.map(d => d.id), project: project?.meta.id || '', projectName: project?.meta.name || '', session: '', opened: Date.now(), done: 0 }, made, asks: [], idx: 0, pos: 0 });
  if (kind === 'reading') { if (!readingBeats(text).length) return goHome('There are no words to read here. Teaching can explain a picture.'); return play(fresh()) }
  if (text.length > MAX_CHARS) return goHome('This is too much for one lesson (about ' + Math.round(words / 1000) + ' thousand words). Pick fewer files or one chapter, or use Reading.');
  if (words < 8 && !docs.some(d => d.pages)) return goHome('That is too short to work with. Paste a link, more text or a file.');
  await ready;
  const target = lessonWords(words, TIMES[$('time0').value], kind), minutes = Math.round(target / PACE), template = localStorage['prompt-' + kind] || defaults[kind];
  let extra = [$('extra').value.trim(), wish, TIMES[$('time0').value] ? '' : 'The listener is in no hurry. Cover every important idea at an easy pace, with more examples.'].filter(Boolean).join('\n- ') || 'None';
  const all = docs.flatMap((d, n) => [...Array(d.pages).keys()].map(i => ({ doc: d.id, i, label: `Document ${n + 1}, page ${i + 1}:` }))), pages = all.slice(0, MAX_PICTURES);
  if (all.length > pages.length) extra += `\n- Only the first ${MAX_PICTURES} pages are attached as pictures. The text covers everything.`;
  const source = docs.map((d, n) => `<document number="${n + 1}" title="${d.title.replace(/["<>]/g, '')}">\n${d.text || '(Only a picture. Look at the attached page.)'}\n</document>`).join('\n');
  request = fill(template, { MINUTES: String(minutes), WORDS: String(target), LISTENER: 'A curious adult with no background in the topic.', EXTRA: extra, SOURCE: source, ICONS: Object.keys(ICONS).join(' ') });
  if (!template.includes('{{SOURCE}}')) request += '\n\n<source>\n' + source + '\n</source>';
  busy(aiName() + (kind === 'teach' ? ' is preparing your lesson' : ' is summarizing'), `About ${minutesText(minutes)} to listen. Usually ready in about ${prepTime(minutes, kind)}.`);
  try {
    for (let tries = 0; ; tries++) {
      const { text: answer, session } = await call('ask', { ai: aiChoice(), session: newId(), prompt: request, pages, name: docs[0].title, project: project?.meta.name || '' });
      if (mine !== job) return;
      try { return startLesson(answer, session) } catch (e) {
        if (e.refused) return goHome(aiName() + ' could not use this: ' + say(e));
        if (tries) throw new Error("The answer from " + aiName() + " wasn't a usable lesson." + (localStorage['prompt-' + kind] ? ' Your edited prompt may be the cause; try restoring the original.' : ''));
      }
    }
  } catch (e) {
    if (mine !== job) return;
    clearInterval(clock); $('busyT').textContent = "That didn't work"; $('busyS').className = 'err'; $('busyS').textContent = say(e); $('manual').hidden = false;
  }
  function startLesson(answer, session) { const made = parseAnswer(answer); flatten(made.scenes); const l = fresh(made); l.meta.session = session; l.meta.ai = S.ai; play(l) }
  make.useAnswer = answer => startLesson(answer, '');
}
$('retry').onclick = () => make(wanted.kind, wanted.material, wanted.wish);
$('copy').onclick = async () => { await call('copy', { text: request }); $('copy').textContent = 'Copied'; setTimeout(() => $('copy').textContent = 'Copy the request', 1500) };
$('useAnswer').onclick = () => { try { make.useAnswer($('answer').value); $('answer').value = '' } catch (e) { $('busyS').textContent = e.refused ? say(e) : "I couldn't read that answer. Copy all of it, from the first { to the last }." } };

async function resume(id) {
  try {
    const l = await load('lessons', id); docs = (await Promise.all(l.meta.docs.map(d => load('docs', d)))).map(d => ({ ...d.meta, text: d.text }));
    l.meta.opened = Date.now(); if (l.meta.done >= .99) l.idx = l.pos = 0; play(l);
  } catch (e) { $('homeErr').textContent = say(e) }
}
let lastSave = Promise.resolve();
function keepPlace() {
  if (!lesson || !main) return; const all = startOf(main, main.length.length);
  Object.assign(lesson, { idx: main.idx, pos: main.pos }); lesson.meta.done = Math.max(0, Math.min(1, (startOf(main, main.idx) + main.pos + 1) / all));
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
let main = null, track = null, playing = false, move = 0, drawn;
const guess = b => b.say.length / 14 + .3, GAP = .3;
const makeTrack = (scenes, staged, beats = flatten(scenes)) => ({ scenes, staged, beats, clips: [], length: beats.map(guess), idx: 0, pos: 0 });
const startOf = (t, i) => t.length.slice(0, i).reduce((a, b) => a + b, 0);
function clip(t, i) {
  return t.clips[i] ||= call('say', { text: t.beats[i].say, voice: voiceChoice() }).then(b64 => {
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
  let url; $('play').textContent = playing ? 'Loading…' : 'Play';
  const slow = setTimeout(() => mine === move && ($('time').textContent = "Getting the voice ready. The first time takes a few minutes."), 4000);
  try { url = await clip(t, i) } catch {
    if (mine !== move) return;
    $('time').textContent = "Skipped a part I couldn't read aloud"; if (playing && i + 1 < t.beats.length) return setTimeout(() => mine === move && go(i + 1), 1500); playing = false; $('play').textContent = 'Play'; return;
  } finally { clearTimeout(slow) }
  if (mine !== move) return;
  au.src = url; au.defaultPlaybackRate = au.playbackRate = +$('rate').value;
  au.onloadedmetadata = () => { if (mine !== move) return; au.currentTime = Math.min(pos, Math.max(0, au.duration - .05)); if (playing) au.play(); update() };
  prepareNext(t, i);
}
au.onended = () => { const mine = move; setTimeout(() => {
  if (mine !== move || !playing) return; if (track.idx + 1 < track.beats.length) return go(track.idx + 1);
  playing = false; update(); if (track !== main) $('askS').textContent = 'Did that help? Ask again, or go back to the lesson.'; else { keepPlace(); if (lesson.made?.quiz?.length) tab('quiz') }
}, GAP * 1000 / au.playbackRate) };
au.ontimeupdate = () => { if (track && !au.seeking) { track.pos = au.currentTime; update() } };
const clockText = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function update() {
  if (!track) return; const now = startOf(track, track.idx) + track.pos, all = startOf(track, track.length.length);
  $('seek').max = all; $('seek').value = now; $('time').textContent = clockText(now) + ' / ' + clockText(all); $('play').textContent = playing ? 'Pause' : 'Play';
}
function seekTo(s) { let i = 0; s = Math.max(0, s); while (i < track.beats.length - 1 && s >= track.length[i]) s -= track.length[i++]; if (i === track.idx && au.readyState && au.src) { au.currentTime = track.pos = Math.min(s, au.duration || s); update() } else go(i, s) }
function toggle() { if (playing) { playing = false; au.pause(); update(); if (track === main) keepPlace() } else { tab('lesson'); playing = true; const last = track.idx === track.beats.length - 1 && au.ended; last ? go(0) : go(track.idx, track.pos) } }
function stopAudio() { move++; playing = false; au.pause(); track = main = null }
const goScene = n => { const i = track.beats.findIndex(b => b.scene >= n); tab('lesson'); go(i < 0 ? track.beats.length - 1 : i) };
$('play').onclick = toggle; $('seek').oninput = e => seekTo(+e.target.value);
$('prev').onclick = () => { const b = track.beats[track.idx]; goScene(b.n > 0 || track.pos > 3 ? b.scene : Math.max(0, b.scene - 1)) }; $('next').onclick = () => goScene(track.beats[track.idx].scene + 1);
$('rate').onchange = () => au.defaultPlaybackRate = au.playbackRate = +$('rate').value;
document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => seekTo(startOf(track, track.idx) + track.pos + +b.dataset.s));
addEventListener('keydown', e => { if (e.code === 'Space' && track && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)) { e.preventDefault(); toggle() } });

function draw() {
  const b = track.beats[track.idx], s = track.scenes[b.scene]; $('scene').textContent = onScreen(s.title || ''); $('cap').textContent = onScreen(b.say);
  if (track.staged && drawn !== s) { $('stage').replaceChildren(picture(s, docs)); drawn = s; $('stage').offsetWidth }
  $('stage').querySelectorAll('[data-at]').forEach(e => { e.classList.toggle('off', e.dataset.at > b.n); e.classList.toggle('now', +e.dataset.at === b.n) });
  [...$('segs').children].forEach((e, i) => { e.className = i < b.scene ? 'past' : ''; e.ariaCurrent = i === b.scene });
  script.querySelector('.now')?.classList.remove('now'); script.querySelector(`[data-i="${track.idx}"]`)?.classList.add('now'); follow();
}
function follow() { const p = script.querySelector('.now'), box = script.parentNode === $('aside') ? $('aside') : script; if (p) box.scrollTo({ top: p.offsetTop - box.clientHeight / 3 }) }
function use(t) {
  track = t; drawn = undefined; const many = t.scenes.length > 1;
  $('stage').hidden = $('cap').hidden = !t.staged; $('scene').hidden = !t.staged; $('segs').hidden = $('prev').hidden = $('next').hidden = !many;
  $('segs').replaceChildren(...(many ? t.scenes.map((s, i) => { const e = el('button'); e.title = s.title || ''; e.setAttribute('aria-label', 'Part ' + (i + 1) + ': ' + (s.title || '')); e.onclick = () => goScene(i); return e }) : []));
  script.replaceChildren(); t.beats.forEach((b, i) => { if (many && t.beats[i - 1]?.scene !== b.scene) el('h3', t.scenes[b.scene].title, script); const p = el('p', b.say, script); p.dataset.i = i; p.onclick = () => go(i) });
  setBeside(beside); go(t.idx, t.pos);
}
function play(l, start = true) {
  clearInterval(clock); lesson = l; const m = l.made; screen('player'); $('title').textContent = l.meta.title; $('ask').hidden = true; $('askS').textContent = '';
  $('tL').textContent = { teach: 'Lesson', summarize: 'Summary', reading: 'Reading' }[l.meta.mode]; $('tQ').hidden = !m?.quiz?.length; showOriginal();
  main = m ? makeTrack(m.scenes, l.meta.mode === 'teach') : makeTrack([{ title: l.meta.title, beats: readingBeats(docs.map(d => d.text).join('\n\n')).map(b => b.say) }], false);
  main.idx = Math.min(l.idx, main.beats.length - 1); main.pos = l.pos; quiz(); notes(); tab('lesson'); playing = start; use(main);
}

// ---- Ask the AI ----
$('askB').onclick = () => { playing = false; au.pause(); update(); tab('lesson'); $('ask').hidden = false; $('askS').textContent = ''; $('q').value = ''; $('q').focus() };
$('ask').querySelector('form').onsubmit = async e => {
  e.preventDefault(); const question = $('q').value.trim(); if (!question) return;
  const mine = ++job, l = lesson, b = track.beats[track.idx], v = track.scenes[b.scene].visual, T = defaults.teach;
  const about = context => fill(defaults.ask, { QUESTION: question, LAST_BEATS: track.beats.slice(Math.max(0, track.idx - 3), track.idx + 1).map(x => x.say).join(' '), CURRENT_VISUAL_ALT: v?.alt || 'Only the words', PREVIOUS_ANSWERS: l.asks.map(a => a.question + ' -> ' + flatten(a.scenes).map(x => x.say).join(' ')).join('\n') || 'None', CONTEXT: context });
  const rules = '\n<rules>\n' + fill(T.slice(T.indexOf('## Speech'), T.indexOf("## If you can't")), { ICONS: Object.keys(ICONS).join(' ') }) + '</rules>\n';
  const shown = v?.kind === 'page' && docs[(v.doc || 1) - 1] ? [{ doc: docs[(v.doc || 1) - 1].id, i: v.page - 1, label: 'The page on screen:' }] : docs.filter(isPicture).map(d => ({ doc: d.id, i: 0, label: d.title }));
  const send = (session, resume) => call('ask', { ai: aiChoice(), session, resume, name: l.meta.title, project: l.meta.projectName, pages: resume ? [] : shown,
    prompt: about(rules + (resume ? '' : '\n<lesson>' + (l.made ? JSON.stringify(l.made.scenes, (k, x) => k === 'svg' ? undefined : x) : 'None. The app reads the material aloud word for word.') + '</lesson>\n<source>\n' + docs.map(d => d.text).join('\n\n').slice(0, MAX_CHARS) + '\n</source>')) });
  $('send').disabled = true; $('askS').textContent = aiName() + ' is thinking of another way to explain it. About 20 to 40 seconds.';
  try {
    let answer, session = (l.meta.ai || 'claude') === S.ai ? l.meta.session : '';   // a chat belongs to the AI that started it
    const ask = async (id, resume) => { const r = await send(id, resume); session = r.session; return parseAnswer(r.text) };
    // The same chat continues, so the AI remembers the material. If that chat is gone, start a new one with everything in it.
    if (session) try { answer = await ask(session, true) } catch (x) { if (mine !== job) return; if (x.refused) throw x; session = '' }
    if (!session) answer = await ask(newId(), false)
    if (mine !== job) return;
    const t = makeTrack(answer.scenes, true); l.meta.session = session; l.meta.ai = S.ai; l.asks.push({ question, scenes: answer.scenes, note: answer.note }); store('lessons', l); notes(); $('askS').textContent = ''; playing = true; use(t);
  } catch (x) { if (mine === job) $('askS').textContent = say(x) } finally { if (mine === job) $('send').disabled = false }
};
$('back').onclick = () => { job++; $('send').disabled = false; call('cancel'); $('ask').hidden = true; if (track === main) return toggle(); playing = true; use(main) };

// ---- Quiz ----
function tab(n) { for (const [id, b] of [['lesson', 'tL'], ['quiz', 'tQ'], ['notes', 'tN']]) { $(id).hidden = id !== n; $(b).ariaPressed = id === n } $('notes').parentNode.scrollTop = 0 }
$('tL').onclick = () => { tab('lesson'); follow() }; $('tQ').onclick = () => tab('quiz'); $('tN').onclick = () => tab('notes');
function quiz() {
  const Q = $('quiz'), list = (lesson.made?.quiz || []).filter(q => q.q && q.options?.length > 1); Q.replaceChildren(); el('h2', 'Check yourself', Q);
  const score = el('p', '', Q); let right = 0, done = 0;
  for (const q of list) {
    const c = el('div', null, Q), order = q.options.map((text, i) => ({ text, good: i === 0, at: Math.random() })).sort((a, b) => a.at - b.at); c.className = 'card'; el('p', q.q, c);
    const buttons = order.map(o => { const b = el('button', o.text, c); b.className = 'opt'; b.onclick = () => {
      buttons.forEach((x, i) => { x.disabled = true; if (order[i].good) { x.classList.add('right'); x.textContent = '✓ ' + order[i].text } }); if (!o.good) { b.classList.add('wrong'); b.textContent = '✕ ' + o.text }
      el('p', (o.good ? 'Yes. ' : 'Not quite. ') + (q.why || ''), c).className = 'why'; right += o.good; done++; score.textContent = right + ' of ' + done + ' right' + (done === list.length ? '. All done.' : '');
    }; return b });
  }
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
  } else el('p', 'Teaching and Summarize make one-page notes. Reading only reads.', N);
  list('Your questions', lesson.asks.map(a => a.question + ' ' + (a.note || '')));
  const r = el('div', null, N); r.className = 'row'; const add = (text, f) => el('button', text, r).onclick = f;
  if (n) add('Download as PDF', () => call('savePDF', { name: lesson.meta.title }).catch(e => el('p', say(e), N).className = 'err'));
  for (const k of ['teach', 'summarize']) if (k !== lesson.meta.mode) add(k === 'teach' ? 'Teach me this' : 'Summarize this', () => { keepPlace(); stopAudio(); project = lesson.meta.project ? { meta: { id: lesson.meta.project, name: lesson.meta.projectName, docs: [] } } : null; make(k, docs).then(() => project && openProjectQuietly(project.meta.id)) });
}
async function openProjectQuietly(id) { try { project = await load('projects', id) } catch { project = null } }

screen('home'); showLibrary();

// ---- Self-test, used only by `TeachMe --check` ----
async function selfCheck(kind, input, data) {
  if (kind === 'settings') { $('tG').click(); await new Promise(r => setTimeout(r, 6000)); return $('settings').innerText }
  await ready; if (kind === 'show') { await resume(input); if (!main) return 'STOPPED: ' + $('homeErr').textContent; playing = false; au.pause(); return 'reopened at ' + main.idx }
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
  $('start').click(); while ($('home').hidden && !main && $('manual').hidden) await new Promise(r => setTimeout(r, 200));
  if (!main) return 'STOPPED: ' + ($('homeErr').textContent || $('busyS').textContent);
  playing = false; au.pause(); update(); await lastSave;
  return JSON.stringify({ minutes: +(startOf(main, main.length.length) / 60).toFixed(1), kinds: main.scenes.map(s => s.visual?.kind), saved: (await call('list', { kind: 'lessons' })).length, lesson: lesson.made && { ...lesson.made } });
}
async function selfShow(n) {
  if (!$('settings').hidden) { $('settings').scrollTop = n * 560; return n < 3 }
  const all = main?.scenes.length || 0;
  if (n < all && main.staged) { const i = main.beats.findLastIndex(b => b.scene === n); main.idx = i; draw(); return true }
  const extra = n - (main?.staged ? all : 0); if (extra === 0) { tab(lesson?.made?.quiz ? 'quiz' : 'lesson'); return !!main } if (extra === 1) { screen('home'); await showLibrary(); return true } if (extra === 2 && main) { screen('player'); tab('notes'); return true } return false;
}
