// Stands in for the Mac side while the app's real page is filmed: sample projects and lessons, and silent clips as long as the narration.
if (location.pathname.endsWith('/app/web/index.html')) {
  localStorage.clear(); localStorage.welcomed = 1; localStorage.checked = Date.now(); localStorage.time = 0; localStorage.theme = new URLSearchParams(location.search).get('theme') || 'light';
  let seed = 7; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;   // the quiz mixes its answers the same way every time
  const day = 864e5, now = Date.now(), LENGTH = { 'Both shops': 1.8, 'One charges': 1.5 };
  const lesson = {
    title: 'Pricing a new product',
    scenes: [
      { title: 'Same coffee, six times the price', beats: ['Both shops sell the same coffee.', 'One charges six times more.'], visual: { kind: 'bars', alt: '', unit: 'rupees', items: [{ label: 'Corner stall', value: 30, at: 0 }, { label: 'Cafe', value: 180, at: 1 }] } },
      { title: 'What are you paying for?', beats: ['So what are people paying for?', 'Everything around the cup.'], visual: { kind: 'cards', alt: '', items: [{ title: 'The room', text: 'A quiet place to sit', icon: 'house', at: 1 }, { title: 'The welcome', text: 'Someone knows your name', icon: 'smile', at: 1 }, { title: 'The time', text: 'An hour of peace', icon: 'clock', at: 1 }] } },
      { title: 'Value before price', beats: ['When the value feels higher than the price, people buy.'], visual: { kind: 'steps', alt: '', items: [{ title: 'Need', text: 'You feel tired', at: 0 }, { title: 'Compare', text: 'Price or value?', at: 0 }, { title: 'Buy', text: 'It feels worth it', at: 0 }] } },
      { title: 'Try it on your own product', beats: ['Before you cut a price, try raising the value.'], visual: { kind: 'cards', alt: '', items: [{ title: 'Raise value', text: 'More profit', icon: 'trending-up', at: 0 }, { title: 'Cut price', text: 'Less profit', icon: 'trending-down', at: 0 }] } }],
    quiz: [{ q: 'Why can a cafe charge more for the same coffee?', options: ['People pay for everything around it', 'Its beans are always better', 'It has fewer customers'], why: 'The room, the welcome and the time are part of what they buy.' },
      { q: 'What should you try before cutting a price?', options: ['Raising the value', 'Selling fewer things', 'Hiding the price'], why: 'A lower price also means less profit.' }],
    notes: { big_idea: 'People do not pay for the product alone. They pay for how much it feels worth.', figures: [1, 2], groups: [{ name: 'Key ideas', points: ['Price is what you pay.', 'Value is what you feel you get.', 'Raise the value before you cut the price.'] }], cautions: ['A higher price can also make things feel better.'] } };
  const answer = { scenes: [{ title: 'Same coffee, different deal', beats: ['At the stall you buy a drink. At the cafe you buy an hour.'], visual: { kind: 'table', alt: '', columns: ['', 'Corner stall', 'Cafe'], rows: [{ cells: ['You get', 'A coffee', 'A coffee, a seat, an hour'], at: 0 }, { cells: ['You pay', '30 rupees', '180 rupees'], at: 0 }, { cells: ['Good for', 'A quick stop', 'Meeting a friend'], at: 0 }] } }] };
  const summary = { title: 'Pricing, the short version', notes: lesson.notes, scenes: [
    { title: 'The main point', beats: ['People rarely know what a thing costs to make.', 'They judge a price by what they expect to pay.'] },
    { title: 'Where that comes from', beats: ['It comes from memory, from the shop, and from whatever sits beside it on the shelf.', 'So the same coffee can feel cheap in one place and expensive in another.'] },
    { title: 'What to do with it', beats: ['Raise the value before you cut the price.', 'Discounts work once, then the full price starts to feel like a penalty.'] }] };
  const doc = { meta: { id: 'doc', title: 'Reading 4', words: 11800 }, text: 'A price is what you pay for something. Value is what you get from it.' };
  const row = (id, title, mode, done, left, ago, project = '') => ({ id, title, mode, done, left, project, docs: ['doc'], opened: now - ago * day });
  const shelf = {
    projects: [{ id: 'p1', name: 'Consumer behaviour', docs: Array(6).fill('doc') }, { id: 'p2', name: 'Finance', docs: Array(3).fill('doc') }, { id: 'p3', name: 'Weekend reading', docs: Array(9).fill('doc') }],
    lessons: [row('l1', 'How companies keep their customers', 'summarize', .82, 2, 0), row('l2', 'What inflation does to your savings', 'teach', .46, 6, 1), row('l3', 'A short history of the zero', 'reading', .2, 11, 2), row('l4', 'How sleep helps you remember', 'teach', 1, 0, 3), row('l5', 'Why cities move their rivers', 'summarize', 1, 0, 5)], docs: [doc.meta] };
  const kokoro = { id: 'kokoro', name: 'Kokoro', about: 'The most natural for long listening. English.', bytes: 1343728045, installed: true, speakers: [{ id: 'af_bella', name: 'Bella, American woman' }, { id: 'am_michael', name: 'Michael, American man' }] };
  const voices = [kokoro, { id: 'pocket', name: 'Pocket', about: 'Expressive, with character voices. English.', bytes: 53e7, installed: false, speakers: [] }, { id: 'paradee', name: 'Paradee', about: 'Tiny, and also speaks Hindi. Less natural than Kokoro.', bytes: 16e6, installed: true, speakers: [{ id: 'af_heart', name: 'Heart, American woman' }, { id: 'hf_alpha', name: 'Alpha, Hindi woman' }] }, { id: 'apple', name: 'Apple voices', about: 'Come with your Mac, with Indian English and Hindi. More robotic.', bytes: 0, installed: true, speakers: [{ id: 'a', name: 'Samantha, American woman' }] }];
  function silence(seconds) {
    const n = Math.round(seconds * 8000) * 2, v = new DataView(new ArrayBuffer(44 + n)), put = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    put(0, 'RIFF'); v.setUint32(4, 36 + n, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, n, true);
    let s = ''; for (const b of new Uint8Array(v.buffer)) s += String.fromCharCode(b); return btoa(s);
  }
  const mac = {
    prompts: () => ['', '', '{{QUESTION}}'], voices: () => voices, inbox: () => [], update: () => ({ here: '1.3', latest: '1.3' }), list: m => shelf[m.kind], load: m => JSON.stringify(m.kind === 'docs' ? doc : { meta: shelf[m.kind].find(x => x.id === m.id) }),
    settings: () => ({ claude: { installed: true, connected: true, plan: 'pro' }, chatgpt: { installed: true, connected: true, models: [] }, voices, servers: { 'http://localhost:11434': { ollama: true, models: { 'gemma4:e2b-it-qat': 43e8 } } } }),
    say: m => silence(Object.entries(LENGTH).find(([k]) => m.text.startsWith(k))?.[1] ?? m.text.length / 15), ask: () => ({ session: 's', text: JSON.stringify(answer) }) };
  Object.defineProperty(window, 'webkit', { value: { messageHandlers: { app: { postMessage: async m => mac[m.op]?.(m) ?? true } } } });

  // What the film asks the page to do. Everything goes through the app's own buttons and functions.
  const start = (meta, made, text) => { docs = [{ ...doc.meta, text }]; play({ meta: { id: 'new', docs: ['doc'], opened: now, ...meta }, made, asks: [], idx: 0, pos: 0 }) };
  window.film = {
    // The page is filmed in a window that isn't in front, where macOS greys out the round buttons. This gives them back their blue.
    async ready() { document.head.append(Object.assign(document.createElement('style'), { textContent: 'input[type=radio]{appearance:none;border-radius:50%;border:1.5px solid #a9b0bb}input[type=radio]:checked{border:5px solid var(--acc)}' })); await ready; await showLibrary(); au.ontimeupdate = au.onended = null; au.play = () => Promise.resolve() },
    type: s => { $('input').value = s }, files: names => setFiles(names.map(n => new File(['x'], n))),
    busy: () => { busy('Claude is preparing your lesson', 'You can start listening in about a minute.'); clearInterval(clock) },
    mode: m => $('m-' + m).click(), home: () => goHome(),
    time(on) { const open = $('timeP').matches(':popover-open'); if (on && !open) $('timeP').showPopover({ source: $('timeB') }); if (!on && open) $('timeP').hidePopover() },
    slide(v) { const e = $('time0'), at = Math.round(v); if (e.dataset.at != at) { e.dataset.at = at; e.step = 1; e.value = at; e.oninput() } e.step = 'any'; e.value = v },
    summarize: () => start({ title: summary.title, mode: 'summarize' }, summary, doc.text),
    ask: () => $('askB').click(), question: s => { $('q').value = s }, send: () => $('ask').querySelector('form').requestSubmit(),
    quiz: () => $('tQ').click(), right: () => [...document.querySelectorAll('#quiz .opt')].find(b => b.textContent.startsWith('People pay')).click(), notes: () => $('tN').click(),
    teach: () => start({ title: lesson.title, mode: 'teach' }, lesson, doc.text), read: text => start({ title: 'Reading 4', mode: 'reading' }, undefined, text),
    beat: i => go(i), reads(s) { let i = 0; while (i < track.beats.length - 1 && s > track.length[i]) s -= track.length[i++]; if (track.idx !== i) go(i); this.spoken(s) }, spoken(s) { if (track) { track.pos = Math.min(Math.max(0, s), track.length[track.idx]); light(); update() } },
    settings: async () => { goHome(); await pause(80); $('tG').click(); await pause(80) }, scroll: part => { const to = id => $(id).offsetTop - 130; $('settings').scrollTop = to('setAI') + (to('setVoice') - to('setAI')) * part },
    ai: n => $('setAI').querySelectorAll('input')[n].click(), voice(id) { const s = $('setVoice').querySelector('select'); s.value = id; s.onchange() },
  };
}
