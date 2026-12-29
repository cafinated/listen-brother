// ---- Settings: which AI, voice, picture reader and page reader to use. Kept in localStorage; Swift reports what is connected and installed. ----
const OLLAMA = 'http://localhost:11434';
const keep = () => localStorage.settings = JSON.stringify(S);
const SUGGESTED = [{ model: 'gemma4:e2b-it-qat', name: 'Gemma 4 small', bytes: 4.3e9 }, { model: 'gemma4:e4b-it-qat', name: 'Gemma 4 medium', bytes: 6.1e9 }].map(m => ({ ...m, where: 'local', address: OLLAMA }));
const keyOf = m => m.address + ' ' + m.model;   // a model on this Mac is chosen by its address and name
const READS = { model: 'glm-ocr:q8_0', name: 'GLM-OCR', bytes: 1.8e9, where: 'local', address: OLLAMA };   // made only for reading text in pictures
const locals = kind => [...({ reader: SUGGESTED.slice(0, 1), eyes: [READS, SUGGESTED[0]] }[kind] || SUGGESTED), ...S.added.filter(a => a.kind === kind && a.where === 'local')];
const chosen = (kind, id) => locals(kind).find(m => keyOf(m) === id);

const aiChoice = () => { const m = chosen('ai', S.ai); return m ? { id: 'local', address: m.address, model: m.model } : { id: S.ai, model: S.model[S.ai] || '' } };
const aiName = () => ({ claude: 'Claude', chatgpt: 'ChatGPT' })[S.ai] || chosen('ai', S.ai)?.name || 'The AI';
const modelOr = (kind, id) => { const m = chosen(kind, id); return m ? { id: 'local', address: m.address, model: m.model } : { id } };
const readerChoice = () => modelOr('reader', S.reader), eyesChoice = () => modelOr('eyes', S.eyes);
function voiceChoice(id = S.voice) { const v = S.added.find(a => a.kind === 'voice' && keyOf(a) === id); return v ? { engine: 'added', address: v.address, model: v.model, speaker: v.speaker } : { engine: id, speaker: S.speaker[id] || '' } }

// The voices Swift can speak with. Hindi and Hinglish need a Hindi one; a conversation needs a second one that sounds different.
let engines = [];
const hindiVoices = () => engines.filter(e => e.installed).flatMap(e => e.speakers.filter(s => /Hindi/.test(s.name)).map(s => ({ id: e.id + ' ' + s.id, name: s.name.split(',')[0] + ' (' + e.name + ')', engine: e.id, speaker: s.id })));
function hindiVoice() { const all = hindiVoices(), v = all.find(x => x.id === S.hindi) || all[0]; return v ? { engine: v.engine, speaker: v.speaker } : voiceChoice() }
function secondVoice(v) {
  const all = engines.find(e => e.id === v.engine)?.speakers || [], me = all.find(s => s.id === v.speaker), place = s => s?.name.split(', ')[1]?.replace(/ (wo)?man$/, ''), woman = s => / woman$/.test(s?.name);
  const others = all.filter(s => s !== me && place(s) === place(me)), other = others.find(s => s.id === 'am_michael' && woman(me)) || others.find(s => woman(s) !== woman(me)) || others[0];
  return other ? { ...v, speaker: other.id } : v;
}

const gb = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e8 ? (b / 1e9).toFixed(2) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : b ? 'under 1 MB' : '';
let seen = null, news = {}, active = {}, trying = 0;   // news: last message per row; active: installs and sign-ins under way
function installing(key, part) { if (!active[key]) return; active[key] = part > 0.01 ? 'Installing ' + Math.floor(part * 100) + '%' : 'Starting…'; const s = document.querySelector(`[data-key="${CSS.escape(key)}"] .state`); if (s) s.textContent = active[key] }

function button(text, run, parent, main) { const b = el('button', text, parent); b.type = 'button'; if (main) b.className = 'main'; b.onclick = run; return b }
function dropdown(options, value, change, label, parent) { const s = el('select', null, parent); s.setAttribute('aria-label', label); options.forEach(o => { const e = el('option', o.name, s); e.value = o.id }); s.value = value; if (s.selectedIndex < 0) s.selectedIndex = 0; s.onchange = () => change(s.value); return s }
/// One option. o: { id, name, about, size, state, good, usable, extra(parent), action: [text, run], remove }
function option(box, group, o) {
  const r = el('div', null, box), l = el('label', null, r), i = el('input', null, l), t = el('span', null, l), side = el('div', null, r); r.dataset.key = o.id; r.className = 'opt-row' + (S[group] === o.id ? ' on' : ''); side.className = 'side';
  i.type = 'radio'; i.name = group; i.checked = S[group] === o.id; i.disabled = !o.usable; i.onchange = () => { S[group] = o.id; keep(); drawSettings() };
  el('b', o.name, t); el('span', o.about, t).className = 'hint';
  if (o.size) el('span', o.size, side).className = 'size';
  const s = el('span', active[o.id] || o.state, side); s.className = 'state' + (o.good && !active[o.id] ? ' good' : ''); s.setAttribute('role', 'status');
  if (o.action && !active[o.id]) button(o.action[0], o.action[1], side, true);
  if (o.remove) { const x = button('', o.remove, side); ui('x', x); x.className = 'x'; x.setAttribute('aria-label', 'Remove ' + o.name + ' from this list'); x.title = 'Remove from this list' }
  if (o.extra && o.usable) { const e = el('div', null, r); e.className = 'extra'; o.extra(e) }
  if (news[o.id]) el('p', news[o.id], r).className = 'err';
}
async function work(id, text, run, failed) {
  active[id] = text; delete news[id]; drawSettings();
  try { if (await run() === false) news[id] = failed } catch (e) { news[id] = say(e) }
  delete active[id]; await refresh();
}
async function refresh() {
  const addresses = S.added.map(a => a.address).filter(Boolean);
  try { seen = await call('settings', { addresses }); engines = seen.voices } catch (e) { $('setErr').textContent = say(e) }
  drawSettings();
}

function localRow(m, kind, about) {
  const server = seen.servers[m.address], size = server?.models[m.model] ?? server?.models[m.model + ':latest'], here = size !== undefined, mine = S.added.includes(m), id = keyOf(m);
  return { id, name: m.name, about, size: gb(size || m.bytes), usable: here, good: here, state: here ? 'Installed' : !server && m.address !== OLLAMA ? 'Not answering' : 'Not installed',
    action: here ? null : server?.ollama ? ['Install', () => work(id, 'Starting…', () => call('install', { key: id, address: m.address, model: m.model }))] : m.address === OLLAMA ? ['Get Ollama', () => call('website', { id: 'ollama' })] : null,
    remove: mine && (() => { S.added = S.added.filter(a => a !== m); if (S[kind] === id) S[kind] = { ai: 'claude', reader: 'defuddle', eyes: 'apple' }[kind]; keep(); drawSettings() }) };
}
function cloudRow(id, name, about, app, models) {
  const s = seen[id], mine = S.added.filter(a => a.kind === 'ai' && a.where === id);
  return { id, name, about, usable: s.connected, good: s.connected, state: s.connected ? 'Connected' + (s.plan ? ' · ' + s.plan[0].toUpperCase() + s.plan.slice(1) + ' plan' : '') : s.installed ? 'Not connected' : app + ' not installed',
    action: s.connected ? null : s.installed ? ['Connect', () => work(id, 'Finish signing in in your browser…', () => call('connect', { id }), 'The sign-in did not finish. Try again, or open Terminal and run: ' + (id === 'claude' ? 'claude auth login' : 'codex login'))] : ['Get it', () => call('website', { id })],
    extra: e => { el('span', 'Model', e); dropdown([...models, ...mine.map(a => ({ id: a.model, name: a.name }))], S.model[id] || '', v => { S.model[id] = v; keep(); drawSettings() }, name + ' model', e);
      const a = mine.find(a => a.model === S.model[id]); if (a) button('Remove this model', () => { S.added = S.added.filter(x => x !== a); S.model[id] = models[0].id; keep(); drawSettings() }, e).className = 'quiet' } };
}
async function tryVoice(id, b) {
  const mine = ++trying, text = b.textContent; b.textContent = 'Loading…'; b.disabled = true; delete news[id];
  try {
    const v = voiceChoice(id), hindi = /hi[-_]IN|^h[fm]_/.test(v.speaker) || /Hindi/.test(seen.voices.find(e => e.id === id)?.speakers.find(s => s.id === v.speaker)?.name);
    const sound = await call('say', { voice: v, text: hindi ? 'नमस्ते! मैं आपको यह पाठ पढ़कर सुनाऊँगी।' : 'Hey! Sit back, and I will read this one to you. It only takes a few minutes.' });
    if (mine === trying && !main) { au.onloadedmetadata = null; au.src = 'data:audio/wav;base64,' + sound; au.playbackRate = 1; await au.play() }
  } catch (e) { news[id] = say(e); drawSettings() } finally { b.textContent = text; b.disabled = false }
}

function drawSettings() {
  const first = !$('welcome').hidden; if (!seen || $('settings').hidden && !first) return;
  const [A, V, E, R] = ['AI', 'Voice', 'Eyes', 'Reader'].map(i => { for (const box of ['set', 'w']) $(box + i)?.replaceChildren(); return $((first ? 'w' : 'set') + i) });
  option(A, 'ai', cloudRow('claude', 'Claude', 'Makes the best lessons and pictures. Uses your own Claude plan.', 'Claude Code', [{ id: 'opus', name: 'Opus, best' }, { id: 'sonnet', name: 'Sonnet, faster' }, { id: 'haiku', name: 'Haiku, quickest' }]));
  option(A, 'ai', cloudRow('chatgpt', 'ChatGPT', 'Uses your own ChatGPT plan.', 'ChatGPT app', [{ id: '', name: 'Automatic' }, ...(seen.chatgpt.models || [])]));
  if (!first) locals('ai').forEach(m => option(A, 'ai', localRow(m, 'ai', 'Runs on this Mac, free and private. Much simpler lessons.')));
  if (!first && !seen.servers[OLLAMA]) el('p', 'Models on this Mac need Ollama, a free app. Install it and open it, then come back here.', A).className = 'hint';
  for (const v of seen.voices) option(V, 'voice', { id: v.id, name: v.name, about: v.about, size: gb(v.bytes), usable: v.installed && v.speakers.length > 0, good: v.installed, state: v.id === 'apple' ? 'Built in' : v.installed ? 'Installed' : 'Not installed',
    action: v.installed ? null : ['Install', () => work(v.id, 'Starting…', () => call('install', { key: v.id, engine: v.id }))],
    extra: e => { S.speaker[v.id] ||= v.speakers[0].id; el('span', 'Voice', e); dropdown(v.speakers, S.speaker[v.id], x => { S.speaker[v.id] = x; keep(); drawSettings() }, v.name + ' voice', e); const b = button('Hear it', () => tryVoice(v.id, b), e) } });
  for (const v of S.added.filter(a => a.kind === 'voice')) { const on = !!seen.servers[v.address], id = keyOf(v); option(V, 'voice', { id, name: v.name, about: v.address, usable: on, good: on, state: on ? 'Ready' : 'Not answering', extra: e => { const b = button('Hear it', () => tryVoice(id, b), e) }, remove: () => { S.added = S.added.filter(a => a !== v); if (S.voice === id) S.voice = 'kokoro'; keep(); drawSettings() } }) }
  if (first) return;
  const hindi = hindiVoices(), h = $('setHindi'); h.replaceChildren(); el('span', 'Voice for Hindi and Hinglish', h); if (hindi.length) dropdown(hindi, S.hindi || hindi[0].id, v => { S.hindi = v; keep() }, 'Hindi voice', h); else el('span', 'Install Paradee to get one.', h).className = 'hint';
  option(E, 'eyes', { id: 'apple', name: 'Apple', about: 'Works best without a download. Quick, and part of your Mac.', usable: true, good: true, state: 'Built in' });
  locals('eyes').forEach(m => option(E, 'eyes', localRow(m, 'eyes', m === READS ? 'Made for reading text, tables and formulas. Slower than Apple.' : m === SUGGESTED[0] ? 'Can also teach, so one download does both. Slower than Apple.' : 'Runs where you told it to. It must be able to see pictures.')));
  option(R, 'reader', { id: 'defuddle', name: 'Defuddle', about: 'Quick, and keeps the most text. Good for almost every page.', size: 'under 1 MB', usable: true, good: true, state: 'Built in' });
  option(R, 'reader', { id: 'readability', name: 'Readability', about: "Firefox's reader view. Stricter: try it when a page still has clutter.", size: 'under 1 MB', usable: true, good: true, state: 'Built in' });
option(R, 'reader', { id: 'page', name: 'Whole page', about: 'Keeps everything, clutter too. Use it when part of an article is missing.', usable: true, good: true, state: 'Built in' });
  locals('reader').forEach(m => option(R, 'reader', localRow(m, 'reader', 'Experimental: Defuddle, then this model removes leftover lines.')));
}
/// The form for adding a model by hand.
for (const f of document.querySelectorAll('form[data-add]')) {
  const kind = f.dataset.add, F = f.elements, where = () => F.where?.value || 'server';
  const show = () => { F.address.parentNode.hidden = where() !== 'server'; F.address.required = where() === 'server' }; if (F.where) F.where.onchange = show; show();
  f.onsubmit = e => {
    e.preventDefault(); const w = where(), model = F.model.value.trim(), address = w === 'server' ? F.address.value.trim().replace(/\/+$/, '').replace(/\/v1$/, '') : OLLAMA, out = f.querySelector('.err');
    if (!/^[A-Za-z0-9][\w.:\/\[\]-]*$/.test(model)) { out.textContent = 'That model name has characters I can’t use. Copy it exactly as its maker writes it.'; return }
    if (w === 'server' && !/^https?:\/\/[^\s/]+/.test(address)) { out.textContent = 'The address should look like http://localhost:1234'; return }
    const cloud = w === 'claude' || w === 'chatgpt', a = { kind, where: cloud ? w : 'local', model, name: F.name.value.trim() || model, ...(cloud ? {} : { address }), ...(kind === 'voice' ? { speaker: F.speaker.value.trim() } : {}) };
    if (S.added.some(x => x.kind === kind && x.where === a.where && x.model === model && x.address === a.address)) { out.textContent = 'You already added this one.'; return }
    S.added.push(a); if (cloud) S.model[w] = model; keep(); out.textContent = ''; f.reset(); show(); f.closest('details').open = false; refresh();
  };
}
$('copyMark').onclick = async () => { await call('copy', { text: "javascript:location.href='listenbrother://add?url='+encodeURIComponent(location.href)" }); $('copyMark').textContent = 'Copied'; setTimeout(() => $('copyMark').textContent = 'Copy the browser button', 1500) };
$('checkUp').onclick = async () => { $('upS').textContent = 'Checking…'; try { const v = await checkUpdate(true); $('upS').textContent = newer(v.latest, v.here) ? 'Version ' + v.latest + ' is out. You have ' + v.here + '. Get it from the start screen.' : 'You have the newest version, ' + v.here + '.' } catch { $('upS').textContent = "I couldn't check. Are you online?" } };
$('wGo').onclick = () => { localStorage.welcomed = 1; goHome() };
$('tG').onclick = () => { project = null; naming(false); goHome(); screen('settings'); drawSettings(); refresh() };
addEventListener('focus', () => { if ((!$('settings').hidden || !$('welcome').hidden) && !Object.keys(active).length) refresh() });   // back from the browser or from installing something
if (localStorage.welcomed) { screen('home'); showLibrary() } else { screen('welcome'); refresh() }
call('voices').then(v => { engines = v; if (v.find(e => e.id === S.voice)?.installed) call('say', { text: '', voice: voiceChoice() }).catch(() => {}) });   // so the first sentence starts quickly; never starts a download by itself
arrived(); checkUpdate().catch(() => {});
