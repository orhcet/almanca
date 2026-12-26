{
const $ = i => document.getElementById(i), API = 'https://api.github.com', REPO = 'almanca-veri';
// kisi.html: kelimeler aynı Excel'den gelir, ilerleme ayrı tutulur ve Excel'e hiç yazılmaz.
const KISI = document.documentElement.dataset.kisi || '', PRE = KISI ? `kisi${KISI}.` : 'alm.';
const LS = { get(k, d) { try { return JSON.parse(localStorage.getItem(PRE + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(PRE + k, JSON.stringify(v)); } catch { say('Telefonun kayıt alanı dolu; son cevap kaydedilemedi.', 0); } } };
const today = () => Core.day(new Date());
let base = LS.get('base', null), state = null, events = KISI ? Core.unpack(LS.get('events', '')) : LS.get('events', []), months = LS.get('months', {}), auth = LS.get('auth', null), mine = LS.get('mine', { sha: '', body: '' });
let device = LS.get('device', ''); if (!device) { device = 'tel-' + Math.random().toString(36).slice(2, 10); LS.set('device', device); }
let cur = null, seen = new Set(), done = 0, undo = null, goneArmed = false, syncing = null, timer = 0;

const el = (t, text, cls) => { const e = document.createElement(t); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const say = (t, ms = 5000) => { $('msg').textContent = t; clearTimeout(say.t); if (ms) say.t = setTimeout(() => $('msg').textContent = '', ms); };
const pending = () => events.filter(e => !state?.acks.has(e.id) && !Core.wiped(e, state?.reset));
const keep = () => LS.set('events', KISI ? Core.pack(events) : events);
function rebuild() { if (base) state = Core.replay(base.rows, base.extra, events); }

/* ---- kayıt ---- */
function record(r, note) {
  const ev = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), w: cur.id, at: Core.stamp(new Date()), dir: cur.dir, r };
  if (note) ev.note = note;
  events.push(ev); keep();
  Core.apply(state, ev); later(); return ev;
}
const later = () => { clearTimeout(timer); timer = setTimeout(() => sync(false), 20000); };

/* ---- tekrar ---- */
function pool() {
  const t = today(), m = $('mode').value, k = $('kurs').value;
  return [...state.words.values()].filter(w => !seen.has(w.id) && Core.isDue(w, t) && (!k || w.kurs === k) && (m === 'all' || (m === 'new') === Core.isNew(w)));
}
function next() {
  const p = pool(); goneArmed = false; $('gone').textContent = 'Bir daha gösterme';
  cur = null; $('ask').dataset.id = '';
  if (p.length) { const w = p[Math.floor(Math.random() * p.length)]; cur = { id: w.id, dir: Math.random() < .5 ? 'DE' : 'TR', open: false }; $('typed').value = ''; $('note').value = ''; }
  drawCard(p.length);
}
function paint(node, w, german) {
  node.className = node.className.replace(/ ?\b(der|die|das)\b/g, ''); node.lang = german ? 'de' : 'tr';
  node.textContent = german ? Core.german(w) : w.tr;
  if (german && w.cat === 'Nomen' && ['der', 'die', 'das'].includes(w.art)) node.classList.add(w.art);
}
/* ---- sesli okuma: telefonun kendi Almanca sesi ---- */
const synth = window.speechSynthesis;
synth?.getVoices();
function speak(text) {
  const all = synth.getVoices(), de = all.filter(v => /^de/i.test(v.lang)), u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', '));
  if (all.length && !de.length) return say('Bu cihazda Almanca ses yüklü değil.');
  u.lang = 'de-DE'; u.rate = .9; const v = de.find(x => x.lang.replace('_', '-') === 'de-DE' && x.localService) || de[0]; if (v) u.voice = v;
  synth.cancel(); synth.speak(u);
}
const spoken = w => Uebung.tidy(w.cat === 'Nomen' ? Core.german(w).replace(' – ', ', die ') : w.word).replace(/[()]/g, ' ');
function speaker(w, text, label = 'Dinle') {
  const b = el('button', label, 'say'); b.type = 'button'; b.hidden = !synth; b.onclick = () => speak(text || spoken(w)); return b;
}
const trDate = d => d ? d.split('-').reverse().join('.') : '–';
function details(w, dl) {
  dl.replaceChildren();
  const add = (k, v) => v && dl.append(el('dt', k), el('dd', v));
  add('Präsens', w.pres); add('Präteritum', w.prat); add('Hilfsverb', w.aux); add('Partizip II', w.part); add('Gegenteil', w.opp); add('Komparativ', w.comp); add('Superlativ', w.sup);
  add('Verwendung', w.use); add('Präposition', w.prep); add('Kasus', w.kasus); add('Örnek', w.ex);
  if (w.ex) dl.lastChild.append(' ', speaker(w, Uebung.sentence(w.ex).de, 'Cümleyi dinle'));
}
function notes(w, ul) {
  ul.replaceChildren(...w.notes.map(n => { const li = el('li', n.text); li.prepend(el('small', trDate(n.date))); return li; }));
  ul.hidden = !w.notes.length;
}
/* ---- yapay zekâya sor: soru kelimeyle birlikte Claude'da açılır, uygulama kendisi bir şey göndermez ---- */
const ASK = ['Ne zaman kullanılır?', 'Benzer kelimelerden farkı ne?', 'Üç kolay örnek cümle ver.'];
function question(w, q) {
  const s = Uebung.sentence(w.ex).de;
  return `Almanca öğreniyorum. Kelime: ${Core.german(w)} (${w.tr}), ${w.cat}.${s ? ` Örnek: ${s}` : ''}\nSorum: ${q}\nTürkçe, kısa ve anlaşılır açıkla. Almanca örneklerin Türkçesini de yaz.`;
}
function asker(w) {
  const d = el('details', null, 'ask'), i = el('textarea'), row = el('div', null, 'chips');
  d.append(el('summary', KISI ? 'Yapay zekâya sor' : 'Claude’a sor'));
  i.rows = 2; i.placeholder = 'Bu kelimeyle ilgili sorun'; i.setAttribute('aria-label', 'Sorun');
  const text = () => question(w, i.value.trim() || ASK[0]);
  let b;
  if (KISI) { // Claude hesabı gerekmez: soru istenen uygulamaya paylaşılır ya da kopyalanır
    b = el('button', navigator.share ? 'Soruyu paylaş' : 'Soruyu kopyala', 'main'); b.type = 'button';
    b.onclick = () => navigator.share ? navigator.share({ text: text() }).catch(() => {}) : copy(text());
  } else {
    b = el('a', 'Claude’da aç', 'main'); b.target = '_blank'; b.rel = 'noopener';
    b.onclick = () => { b.href = 'https://claude.ai/new?q=' + encodeURIComponent(text()); copy(text()); };
    b.href = 'https://claude.ai/new';
  }
  row.append(...ASK.map(q => { const c = el('button', q); c.type = 'button'; c.onclick = () => { i.value = q; }; return c; }));
  d.append(row, i, b); if (!KISI) d.append(el('p', 'Soru ayrıca kopyalanır. Claude boş açılırsa yapıştırman yeterli.'));
  return d;
}
const copy = t => navigator.clipboard?.writeText(t).then(() => say('Soru kopyalandı.'), () => {});
function drawCard(n = pool().length) {
  const w = cur && state.words.get(cur.id), open = !!cur?.open;
  $('counter').textContent = `Bugün ${state.days[today()] || 0} bitti, ${n} kaldı`;
  $('card').hidden = !w; $('empty').hidden = !!w; $('show').hidden = !w || open; $('rate').hidden = !open; $('under').hidden = !w && !undo;
  $('skip').hidden = $('gone').hidden = !w; $('undo').hidden = !undo;
  if (!w) { $('emptyT').textContent = 'Bugünkü tekrarlar tamamlandı!'; $('emptyP').textContent = 'Bu seçimde gösterilecek kelime kalmadı. Yukarıdan başka bir grup seçebilirsin.'; return; }
  $('cat').textContent = [w.cat, w.kurs].filter(Boolean).join(' – '); $('dir').textContent = cur.dir === 'DE' ? 'Deutsch → Türkisch' : 'Türkçe → Deutsch';
  $('ptbar').style.width = w.pts * 10 + '%'; $('pts').textContent = `${Core.level(w.pts)}, ${w.pts.toLocaleString('tr')} / 10`;
  $('prev').textContent = w.cnt ? `${trDate(w.last)}, ${w.lastResult || '–'}` : 'İlk kez';
  paint($('q'), w, cur.dir === 'DE'); $('a').hidden = !open; $('details').hidden = $('noteBox').hidden = !open; $('typed').hidden = open; $('ask').hidden = !open; $('say').hidden = !synth || (cur.dir !== 'DE' && !open);
  const mine = $('typed').value.trim(); $('mine').hidden = !open || !mine;
  if (open) { paint($('a'), w, cur.dir !== 'DE'); details(w, $('dl')); notes(w, $('notes')); if ($('ask').dataset.id !== String(w.id)) { $('ask').dataset.id = w.id; $('ask').replaceChildren(asker(w)); } $('mine').textContent = 'Senin cevabın: ' + mine; }
}
Object.entries(Core.RESULT).forEach(([k, r], i) => {
  const b = el('button', k, 'r' + i); b.append(el('small', r.days + ' gün'));
  b.onclick = () => { if (!cur?.open) return; saveNote(); const back = { ...cur, open: true }; const ev = record(k); seen.add(cur.id); undo = { ev, back }; next(); };
  $('rate').append(b);
});
$('show').onclick = () => { cur.open = true; drawCard(); };
$('say').onclick = () => cur && speak(spoken(state.words.get(cur.id)));
$('typed').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('typed').blur(); $('show').click(); } };
$('skip').onclick = () => { saveNote(); seen.add(cur.id); undo = null; next(); };
$('gone').onclick = () => {
  if (!goneArmed) { goneArmed = true; $('gone').textContent = 'Emin misin? Evet, çıkar'; return; }
  saveNote(); const back = { ...cur }, ev = record('Gone'); seen.add(cur.id); undo = { ev, back }; next();
};
$('undo').onclick = () => {
  if (!undo) return; const { ev, back } = undo; undo = null;
  events = events.filter(e => e.id !== ev.id); keep();
  seen.delete(ev.w); rebuild(); cur = back; later(); drawCard();
};
// Kaydet'e basılmadan başka düğmeye geçilirse de not kaybolmaz.
function saveNote() { const t = Core.clean($('note').value); if (!t || !cur) return false; record('Note', t); $('note').value = ''; return true; }
$('saveNote').onclick = () => { if (saveNote()) { drawCard(); say('Not kaydedildi.'); } };
for (const id of ['mode', 'kurs']) $(id).onchange = () => { LS.set(id, $(id).value); if (state) { undo = null; next(); } };

/* ---- ara ---- */
let openHit = 0;
function drawSearch() {
  if (!state) return;
  const q = $('find').value.trim().toLocaleLowerCase('tr'), q2 = $('find').value.trim().toLowerCase(), c = $('fcat').value, l = $('flev').value;
  const r = [...state.words.values()].filter(w => (!c || w.cat === c) && (!l || Core.level(w.pts) === l) && (!q || String(w.id) === q || w.word.toLowerCase().includes(q2) || w.tr.toLocaleLowerCase('tr').includes(q)));
  $('hitn').textContent = `${r.length} kelime` + (r.length > 60 ? ', ilk 60' : '');
  $('hits').replaceChildren(...r.slice(0, 60).map(w => {
    const li = el('li'), b = el('button'), t = el('b'); paint(t, w, true); b.append(t, el('small', w.tr)); li.append(b);
    b.setAttribute('aria-expanded', openHit === w.id); b.onclick = () => { openHit = openHit === w.id ? 0 : w.id; drawSearch(); };
    if (openHit === w.id) {
      const d = el('div', null, 'hit'), dl = el('dl'); details(w, dl); d.append(speaker(w));
      dl.append(el('dt', 'Seviye'), el('dd', `${Core.level(w.pts)}, ${w.pts.toLocaleString('tr')} / 10`), el('dt', 'Tekrar'), el('dd', w.status === 'Gelernt' ? 'Öğrenildi' : w.cnt ? `${w.cnt} kez, sıradaki ${trDate(w.next)}` : 'Henüz yok')); d.append(dl); if (w.notes.length) { const u = el('ul', null, 'notes'); notes(w, u); d.append(el('h2', 'Notiz'), u); } d.append(asker(w)); li.append(d);
    }
    return li;
  }));
}
for (const id of ['find', 'fcat', 'flev']) $(id).oninput = drawSearch;

/* ---- istatistik ---- */
function drawStats() {
  if (!state) return;
  const W = [...state.words.values()], t = today(), n = f => W.filter(f).length, total = Object.values(state.days).reduce((a, b) => a + b, 0);
  $('nums').replaceChildren(...[[W.length, 'toplam kelime'], [n(w => w.status === 'Aktiv'), 'aktif'], [n(w => w.status === 'Gelernt'), 'öğrenildi'], [total, 'tekrar'], [n(w => w.status !== 'Gelernt' && w.next && w.next < t), 'gecikmiş kelime'], [n(Core.isNew), 'hiç çalışılmamış']].map(([a, b]) => { const d = el('div'); d.append(el('b', a.toLocaleString('tr')), el('span', b)); return d; }));
  const S = W.filter(w => w.cnt);
  $('levels').replaceChildren(...['Neu', 'Anfänger', 'Im Aufbau', 'Sicher', 'Beherrscht'].map(l => { const c = S.filter(w => Core.level(w.pts) === l).length, r = el('div', null, 'lv'), b = el('div', null, 'bar'), i = el('i'); i.style.width = 100 * c / (S.length || 1) + '%'; b.append(i); r.append(el('span', l), b, el('span', c)); return r; }), el('small', 'Yalnızca en az bir kez çalışılan kelimeler.'));
  const D = [...Array(14)].map((_, i) => Core.addDays(t, i - 13)), mx = Math.max(1, ...D.map(d => state.days[d] || 0));
  $('days').replaceChildren(...D.map(d => { const c = state.days[d] || 0, x = el('div', c || ''), i = el('i'); i.style.height = 70 * c / mx + '%'; x.append(i, el('span', Number(d.slice(8)))); return x; }));
}

/* ---- GitHub eşitleme ---- */
async function gh(path, opt = {}, raw) {
  let r;
  try { r = await fetch(API + path, { cache: 'no-store', ...opt, headers: { Authorization: 'Bearer ' + auth.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' } }); }
  catch { throw { code: 'offline' }; }
  if (!r.ok) throw { code: r.status };
  return raw ? r.text() : r.json();
}
const repo = () => `/repos/${auth.login}/${REPO}`;
const b64 = s => { let o = ''; for (const c of new TextEncoder().encode(s)) o += String.fromCharCode(c); return btoa(o); };
// Kişisel ilerleme: her ay için bir dosya. Uzaktaki kayıtlarla birleştirilir, hiçbiri silinmez.
const month = e => e.at.slice(0, 7), ofMonth = m => events.filter(e => month(e) === m);
const unsent = () => Object.entries(events.reduce((c, e) => (c[month(e)] = (c[month(e)] || 0) + 1, c), {})).reduce((n, [m, c]) => n + Math.max(0, c - (months[m]?.n || 0)), 0);
async function pushOwn(again) {
  const dir = `${repo()}/contents/kisiler/${KISI}`;
  let list = [];
  try { list = await gh(dir); } catch (e) { if (e.code !== 404) throw e; }
  let merged = false;
  for (const f of list) {
    const m = /^(\d{4}-\d\d)\.txt$/.exec(f.name)?.[1];
    if (!m || months[m]?.sha === f.sha) continue;
    const got = Core.parseEvents(await gh(`${repo()}/git/blobs/${f.sha}`, {}, true)), have = new Set(events.map(e => e.id));
    const add = got.filter(e => !have.has(e.id));
    if (add.length) { events.push(...add); merged = true; }
    months[m] = { sha: f.sha, n: got.length };
  }
  if (merged) { keep(); if (base) { rebuild(); drawCard(); } }
  LS.set('months', months);
  for (const m of new Set(events.map(month))) {
    const own = ofMonth(m);
    if (own.length === (months[m]?.n || 0)) continue;
    if (undo && own.includes(undo.ev)) { undo = null; $('undo').hidden = true; }
    try {
      const r = await gh(`${dir}/${m}.txt`, { method: 'PUT', body: JSON.stringify({ message: 'Tekrar: ' + own.length + ' kayıt', content: b64(Core.serialize(own)), ...(months[m] && { sha: months[m].sha }) }) });
      months[m] = { sha: r.content.sha, n: own.length }; LS.set('months', months);
    } catch (e) {
      if (again || (e.code !== 409 && e.code !== 422)) throw e;
      return pushOwn(true);
    }
  }
}
async function push() {
  if (KISI) return pushOwn();
  const list = pending(), body = Core.serialize(list);
  if (body === mine.body || (!list.length && !mine.body)) return;
  if (undo && list.includes(undo.ev)) { undo = null; $('undo').hidden = true; }
  const path = `${repo()}/contents/telefon/${device}.txt`;
  const put = sha => gh(path, { method: 'PUT', body: JSON.stringify({ message: 'Telefon: ' + list.length + ' kayıt', content: b64(body), ...(sha && { sha }) }) });
  let r;
  try { r = await put(mine.sha); }
  catch (e) { // dosya başka bir sürümde: güncel sha ile bir kez daha
    if (e.code !== 409 && e.code !== 422) throw e;
    const f = (await gh(`${repo()}/contents/telefon`)).find(x => x.name === device + '.txt');
    r = await put(f?.sha);
  }
  mine = { sha: r.content.sha, body }; LS.set('mine', mine);
}
async function pull() {
  const f = (await gh(`${repo()}/contents/`)).find(x => x.name === 'excel_kelimeler.txt');
  if (!f) { if (!base) throw { code: 'empty' }; return; }
  if (f.sha === base?.sha) return;
  const s = Core.parse(await gh(`${repo()}/git/blobs/${f.sha}`, {}, true));
  if (!s.complete) throw { code: 'format' };
  base = { sha: f.sha, gen: s.gen, rows: KISI ? s.rows.map(Core.wordOnly) : s.rows, extra: KISI ? [] : s.extra }; LS.set('base', base);
  rebuild(); events = events.filter(e => !state.acks.has(e.id) && !Core.wiped(e, state.reset)); keep(); rebuild(); fillKurs();
  if (!cur || !state.words.has(cur.id)) next(); else drawCard();
}
if (KISI) document.querySelectorAll('[data-own]').forEach(e => e.textContent = e.dataset.own);
const ERR = { offline: 'İnternet yok. Çalışmaya devam edebilirsin, cevapların kayıtlı.', 401: 'Anahtar geçersiz ya da süresi dolmuş. Aşağıdan yeni bir anahtar gir.', 403: 'Anahtarın yazma izni yok. Contents izni “Read and write” olmalı.', 404: 'almanca-veri deposuna ulaşılamadı. Anahtarda bu depo seçili mi?', empty: 'Excel henüz kelime göndermedi. Excel’de TelefonlaEsitle makrosunu çalıştır, sonra yeniden dene.', format: 'Excel dosyası eksik görünüyor. Excel’de yeniden eşitle.' };
if (KISI) Object.assign(ERR, { 401: 'Anahtar geçersiz ya da süresi dolmuş. Yeni bir anahtar iste.', 403: 'Bu anahtarla kayıt yapılamıyor. Yeni bir anahtar iste.', 404: 'Kelimelere ulaşılamadı. Yeni bir anahtar iste.', empty: 'Kelime listesi henüz hazır değil. Birazdan yeniden dene.', format: 'Kelime listesi şu an güncelleniyor. Birazdan yeniden dene.' });
function sync(manual) {
  if (syncing || !auth) return syncing;
  clearTimeout(timer); timer = 0;
  return syncing = (async () => {
    $('syncBtn').disabled = true; $('syncState').textContent = 'Eşitleniyor…';
    try {
      await push(); await pull();
      LS.set('synced', Date.now()); showSynced(); if (manual) say('Eşitlendi.');
    } catch (e) {
      const m = ERR[e?.code] || 'Şu an GitHub’a ulaşılamadı. Cevapların kayıtlı, sonra yeniden denenecek.';
      $('syncState').textContent = m; if (manual || e?.code === 401) say(m, 8000);
    } finally { $('syncBtn').disabled = false; syncing = null; drawSync(); }
  })();
}
const showSynced = () => { const t = LS.get('synced', 0); if (t) $('syncState').textContent = 'Son eşitleme: ' + new Date(t).toLocaleString('tr', { dateStyle: 'short', timeStyle: 'short' }); };
function drawSync() {
  if (!state) return; const n = KISI ? unsent() : pending().length;
  if (KISI) { $('syncPend').textContent = n ? `${n} cevap gönderilmeyi bekliyor.` : 'Bütün cevapların yedeklendi.'; $('syncGen').textContent = `Kelime listesi: ${base.gen.slice(0, 16).replace('T', ' ')}, ${state.words.size} kelime.`; return; }
  $('syncPend').textContent = n ? `${n} kayıt Excel’in işlemesini bekliyor.` : 'Excel’e aktarılmayı bekleyen kayıt yok.';
  $('syncGen').textContent = 'Kelime listesi: ' + base.gen.slice(0, 16).replace('T', ' ') + ' tarihli Excel kaydı' + `, ${state.words.size} kelime.`;
}
$('syncBtn').onclick = () => sync(true);

/* ---- gezinme ve açılış ---- */
const training = Uebung.mount({ words: () => state.words, el, paint, details, notes, speaker, asker, get: LS.get, set: LS.set });
const draw = { review: () => state && drawCard(), train: () => state && training.open(), search: drawSearch, stats: drawStats, sync: drawSync };
const nav = [...document.querySelectorAll('nav button')];
function go(v) { synth?.cancel(); nav.forEach(b => { const on = b.dataset.v === v; $('v-' + b.dataset.v).hidden = !on; on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }); draw[v](); document.querySelector('main').scrollTop = 0; }
nav.forEach(b => b.onclick = () => go(b.dataset.v));
function fillKurs() { const v = $('kurs').value || LS.get('kurs', ''), o = [...new Set([...state.words.values()].map(w => w.kurs).filter(Boolean))].sort(); $('kurs').replaceChildren(new Option('Tüm kurslar', ''), ...o.map(k => new Option(k, k))); $('kurs').value = o.includes(v) ? v : ''; const x = $('exKurs').value || LS.get('exKurs', ''); $('exKurs').replaceChildren(...[...$('kurs').options].map(q => new Option(q.text, q.value))); $('exKurs').value = o.includes(x) ? x : ''; }
function empty(h, p) { $('counter').textContent = ''; $('card').hidden = $('show').hidden = $('rate').hidden = $('under').hidden = true; $('empty').hidden = false; $('emptyT').textContent = h; $('emptyP').textContent = p; }
async function start() {
  $('mode').value = LS.get('mode', 'all');
  const setup = !auth;
  document.querySelector('nav').hidden = setup; $('v-setup').hidden = !setup; if (setup) { nav.forEach(b => $('v-' + b.dataset.v).hidden = true); return; }
  go('review'); showSynced();
  if (base) { rebuild(); fillKurs(); next(); } else empty('Kelimeler bekleniyor', 'Excel’den gelen liste indiriliyor…');
  await sync(false);
  if (!base) empty('Kelimeler henüz gelmedi', $('syncState').textContent);
}
/* ---- kurulum ---- */
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iPhone|iPad/.test(navigator.userAgent);
$('installFirst').hidden = standalone;
// iPhone'da Safari ile ana ekran uygulamasının kaydı ayrıdır: anahtar yalnızca uygulamada girilsin.
if (KISI && ios && !standalone) $('keyBox').hidden = $('token').hidden = $('connect').hidden = true;
$('howInstall').textContent = ios ? 'Safari’de Paylaş simgesine dokun, sonra Ana Ekrana Ekle’yi seç.' : 'Chrome’da ⋮ menüsünden Ana ekrana ekle’yi, sonra Yükle’yi seç.';
$('connect').onclick = async () => {
  const token = $('token').value.trim(); if (!token) return;
  $('connect').disabled = true; const old = auth; auth = { token, login: '' };
  try { auth.login = (await gh('/user')).login; await gh(`${repo()}/contents/`); LS.set('auth', auth); $('token').value = ''; $('cancel').hidden = true; $('msg').textContent = ''; navigator.storage?.persist?.(); start(); }
  catch (e) { auth = old; say(e?.code === 'offline' ? 'İnternete bağlanılamadı.' : ERR[e?.code] || 'Bağlanılamadı, birazdan yeniden dene.', 0); }
  finally { $('connect').disabled = false; }
};
// Eski anahtar, yenisi çalışana kadar saklanır.
$('reset').onclick = () => { document.querySelector('nav').hidden = $('v-sync').hidden = true; $('v-setup').hidden = $('cancel').hidden = false; $('token').value = ''; };
$('cancel').onclick = () => { $('v-setup').hidden = $('cancel').hidden = true; document.querySelector('nav').hidden = false; say(''); go('sync'); };
document.addEventListener('visibilitychange', () => { if (!state) return; if (document.hidden) { if (timer) sync(false); } else if (Date.now() - LS.get('synced', 0) > 60000) sync(false); });
addEventListener('online', () => sync(false));
start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
