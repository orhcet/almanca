// Excel'deki Module2 (Wiederholung) kurallarının aynısı. Sayfadan bağımsız, tek başına test edilebilir.
const Core = (() => {
  const RESULT = {
    Again: { days: 2, pts: -2 },
    Hard: { days: 3, pts: -1 },
    Good: { days: 4, pts: 0.5 },
    Easy: { days: 7, pts: 1.5 },
  };
  // W satırındaki sütun sırası = tblWortliste sırası + son değerlendirme
  const COLS = ['id', 'cat', 'art', 'word', 'plural', 'tr', 'pres', 'prat', 'aux', 'part', 'opp', 'comp', 'sup', 'use', 'prep', 'kasus', 'kurs', 'ex', 'last', 'next', 'pts', 'cnt', 'status', 'lastResult'];

  const two = n => String(n).padStart(2, '0');
  const day = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const stamp = d => `${day(d)}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return day(new Date(y, m - 1, d + n)); };

  function wordFromRow(row) {
    const f = row.split('\t'), w = {};
    COLS.forEach((c, i) => { w[c] = f[i] || ''; });
    w.id = Number(w.id); w.pts = Number(w.pts) || 0; w.cnt = Number(w.cnt) || 0;
    if (w.cat === 'Adjektive') w.cat = 'Adjektiv';
    w.notes = [];
    return w;
  }

  // Excel'in yazdığı dosya. Yarım kalmış bir dosya hata verir, kullanılmaz.
  function parse(text) {
    const out = { gen: '', count: 0, rows: [], extra: [], complete: false };
    for (const line of text.split(/\r?\n/)) {
      const k = line.charAt(line.charCodeAt(0) === 0xfeff ? 1 : 0), body = line.slice(line.indexOf('\t') + 1);
      if (line.indexOf('\t') !== (line.charCodeAt(0) === 0xfeff ? 2 : 1)) continue;
      if (k === 'H') { const f = body.split('\t'); out.gen = f[1]; out.count = Number(f[2]); }
      else if (k === 'W') out.rows.push(body);
      else if (k === 'N' || k === 'D' || k === 'A' || k === 'R') out.extra.push(k + '\t' + body);
      else if (k === 'Z') out.complete = Number(body) === out.rows.length && out.rows.length === out.count;
    }
    return out;
  }

  function build(rows, extra) {
    const words = new Map(), days = {}, acks = new Set(); let reset = '';
    for (const r of rows) { const w = wordFromRow(r); if (w.id) words.set(w.id, w); }
    for (const l of extra) {
      const f = l.split('\t');
      if (f[0] === 'N') words.get(Number(f[1]))?.notes.push({ date: f[2], text: f[3] || '' });
      else if (f[0] === 'D') days[f[1]] = (days[f[1]] || 0) + Number(f[2]);
      else if (f[0] === 'A') acks.add(f[1]);
      else if (f[0] === 'R') reset = f[1];
    }
    return { words, days, acks, reset };
  }

  // Excel'de istatistikler sıfırlandıysa önceki cevaplar sayılmaz; notlar kalır.
  const wiped = (e, reset) => !!reset && e.r !== 'Note' && e.at < reset;
  function apply(state, ev) {
    const w = state.words.get(ev.w);
    if (!w) return;
    const d = ev.at.slice(0, 10);
    if (ev.r === 'Note') { w.notes.push({ date: d, text: ev.note }); return; }
    state.days[d] = (state.days[d] || 0) + 1;
    if (ev.r === 'Gone') { w.status = 'Gelernt'; w.lastResult = 'Bir Daha Gösterme'; return; }
    const r = RESULT[ev.r];
    w.pts = Math.min(10, Math.max(0, w.pts + r.pts));
    w.cnt += 1;
    if (!w.last || d >= w.last) { w.last = d; w.next = addDays(d, r.days); w.lastResult = ev.r; }
    if (w.status !== 'Gelernt') w.status = 'Aktiv';
  }

  function replay(rows, extra, events) {
    const s = build(rows, extra);
    events.filter(e => !s.acks.has(e.id) && !wiped(e, s.reset)).sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1).forEach(e => apply(s, e));
    return s;
  }

  const isNew = w => w.status === 'Neu' || w.status === '';
  const isDue = (w, today) => w.status !== 'Gelernt' && (isNew(w) || (!!w.next && w.next <= today));
  const level = p => p < 2 ? 'Neu' : p < 4 ? 'Anfänger' : p < 7 ? 'Im Aufbau' : p < 9 ? 'Sicher' : 'Beherrscht';
  const german = w => w.cat === 'Nomen' ? [w.art, w.word].filter(Boolean).join(' ') + (w.plural ? ' – ' + w.plural : '') : w.word;

  // Telefonun yazdığı dosya
  const clean = s => String(s ?? '').replace(/[\t\r\n]+/g, ' ').trim();
  function serialize(events) {
    const l = [...events].sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0).map(e => ['E', e.id, e.w, e.at, e.dir || '', e.r, clean(e.note)].join('\t'));
    return ['H\t1\tphone', ...l, 'Z\t' + l.length, ''].join('\r\n');
  }
  function parseEvents(text) {
    return text.split(/\r?\n/).map(l => l.split('\t')).filter(f => f[0] === 'E' && f.length > 5 && Number(f[2]) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(f[3]) && (RESULT[f[5]] || f[5] === 'Gone' || f[5] === 'Note'))
      .map(f => ({ id: f[1], w: Number(f[2]), at: f[3], dir: f[4], r: f[5], ...(f[6] && { note: f[6] }) }));
  }
  // Telefonda az yer kaplaması için cevaplar düz metin olarak saklanır.
  const pack = events => events.map(e => ['E', e.id, e.w, e.at, e.dir || '', e.r, clean(e.note)].join('\t').trimEnd()).join('\n');
  const unpack = text => parseEvents(text || '');
  // Kelime satırından ilerleme sütunlarını (S-W ve son değerlendirme) çıkarır.
  const wordOnly = row => { const f = row.split('\t').slice(0, COLS.indexOf('last')); while (f.length < COLS.length) f.push(''); return f.join('\t'); };
  return { wiped, parseEvents, pack, unpack, wordOnly, RESULT, parse, build, apply, replay, isNew, isDue, level, german, serialize, clean, day, stamp, addDays };
})();
if (typeof module !== 'undefined') module.exports = Core;
