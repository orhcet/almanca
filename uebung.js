// Alıştırmalar: hiçbir cevap kaydedilmez, puanlara ve istatistiğe dokunmaz.
const Uebung = (() => {
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tidy = s => String(s || '').replace(/\u00AD/g, '').replace(/\s+/g, ' ').trim();
  // Umlaut yerine ae/oe/ue, ß yerine ss yazılabilir.
  const norm = s => tidy(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[.,!?;:]/g, '').trim();
  const alts = s => tidy(s).split(/\s*\/\s*/).filter(Boolean);

  /* ---- fiil ---- */
  const core = s => norm(s).replace(/^(ist|hat|bin|habe) /, '').replace(/(^| )sich(?= |$)/g, ' ').replace(/\s+/g, ' ').trim();
  const same = (given, right) => !!core(given) && [right, ...alts(right)].some(x => core(x) === core(given));
  const sameAux = (given, right) => alts(right).includes(given);
  const perfekt = w => alts(w.aux).map(a => a === 'sein' ? 'ist' : 'hat').join(' / ') + ' ' + tidy(w.part).replace(/(^|\/ )(ist|hat) /g, '$1');

  /* ---- örnek cümle ---- */
  // "Cümle. (Türkçesi.)" biçimini ayırır.
  function sentence(ex) { const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(tidy(ex)); return m ? { de: m[1], tr: m[2] } : { de: tidy(ex), tr: '' }; }

  const VERB_END = '(?:e|st|est|t|et|en|n|te|test|ten|tet|ete|eten)', ADJ_END = '(?:e|en|er|es|em|ere|eren|erer|eres|erem|sten|ste|ster|stes)?';
  function patterns(w) {
    const word = tidy(w.word).replace(/\s*\([^)]*\)/g, ''), out = [];
    if (w.cat === 'Nomen') { for (const x of [word, ...alts(w.plural)]) out.push([esc(x) + '(?:n|s|es)?']); return out; }
    if (w.cat === 'Adjektiv') {
      for (const x of alts(word)) out.push([esc(x) + ADJ_END], ...(/e[lr]$/.test(x) ? [[esc(x.slice(0, -2) + x.slice(-1)) + ADJ_END]] : []));
      for (const x of [...alts(w.comp), ...alts(w.sup).map(s => s.replace(/^am /, ''))]) out.push([esc(x) + '(?:e|en|er|es|em)?']);
      return out;
    }
    if (w.cat === 'Verb') {
      const inf = word.replace(/^sich /, '').split(' ')[0], single = !/ /.test(word.replace(/^sich /, ''));
      if (!single) return [[esc(word)]];
      const strip = s => tidy(s).replace(/^(ist|hat) /, '').replace(/(^| )sich(?= |$)/g, ' ').replace(/\s+/g, ' ').trim();
      const pres = alts(w.pres).map(strip), part = pres.map(p => p.split(' ')).find(p => p.length === 2)?.[1];
      const base = part && inf.startsWith(part) ? inf.slice(part.length) : inf, stem = base.replace(/e?n$/, '');
      const fin = [esc(stem) + VERB_END, ...pres.map(p => p.split(' ')[0]).flatMap(p => [esc(p), esc(p.replace(/t$/, '')) + 'st']), ...alts(w.prat).map(strip).map(p => esc(p.split(' ')[0]) + '(?:st|est|en|n|t|et)?')].filter(Boolean);
      out.push([esc(inf)], ...alts(w.part).map(strip).map(p => [esc(p)]));
      for (const f of fin) out.push(part ? [f, esc(part)] : [f]);
      if (part && inf.startsWith(part)) out.push([esc(part + 'zu' + base)]);
      return out;
    }
    return alts(word).map(x => [esc(x)]);
  }
  // Cümlede kelimenin geçtiği yeri bulur. Ayrılan fiillerde iki boşluk olur ("holt … ab").
  function gap(w) {
    const { de, tr } = sentence(w.ex); if (!de) return null;
    const L = '(?<![\\p{L}\\p{N}-])', R = '(?![\\p{L}\\p{N}-])';
    for (const p of patterns(w)) {
      const m = new RegExp(p.map(x => L + '(' + x + ')' + R).join('[^.!?]*'), 'dui').exec(de);
      if (!m) continue;
      const spots = m.indices.slice(1), parts = []; let at = 0;
      for (const [a, b] of spots) { parts.push(de.slice(at, a), null); at = b; }
      parts.push(de.slice(at));
      if (!parts.some(x => x && /\p{L}/u.test(x))) return null;
      return { parts, answers: spots.map(([a, b]) => de.slice(a, b)), de, tr };
    }
    return null;
  }

  const HARD = { 'Again,Hard': 'Again ve Hard', Again: 'Yalnızca Again', Hard: 'Yalnızca Hard' };
  const KINDS = {
    artikel: w => w.cat === 'Nomen' && ['der', 'die', 'das'].includes(w.art),
    fiil: w => !!(w.cat === 'Verb' && w.prat && w.part && w.aux),
    zor: (w, o) => w.status !== 'Gelernt' && o.hard.split(',').includes(w.lastResult),
    bosluk: w => !!w.ex && !!gap(w),
  };
  const pick = (words, kind, o) => words.filter(w => (!o.kurs || w.kurs === o.kurs) && (kind === 'zor' || !o.scope || (o.scope === 'hard' ? ['Again', 'Hard'].includes(w.lastResult) : w.cnt > 0)) && KINDS[kind](w, o));

  /* ---- ekran ---- */
  function mount({ words, el, paint, details, notes, speaker, asker, get, set }) {
    const $ = i => document.getElementById(i), box = $('ex');
    let kind = get('exKind', 'artikel'), queue = [], cur = null, wrongs = [], turn = 0;
    if (!KINDS[kind]) kind = 'artikel';
    $('exHard').append(...Object.entries(HARD).map(([v, t]) => new Option(t, v))); $('exHard').value = get('exHard', 'Again,Hard');
    if (!$('exHard').value) $('exHard').value = 'Again,Hard';
    $('exScope').value = get('exScope', '');
    const opts = () => ({ kurs: $('exKurs').value, scope: $('exScope').value, hard: $('exHard').value });
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const button = (t, cls, f) => { const b = el('button', t, cls); b.type = 'button'; b.onclick = f; return b; };

    function reset() { queue = shuffle(pick([...words().values()], kind, opts()).map(w => w.id)); wrongs = []; turn = 0; cur = null; next(); }
    // Bilinmeyen kelime birkaç soru sonra yeniden gelir.
    function next() {
      turn++; let id;
      if (wrongs.length && (wrongs[0].at <= turn || !queue.length)) id = wrongs.shift().id; else id = queue.shift();
      if (id != null && !words().has(id)) return next();
      cur = id == null ? null : { id, dir: Math.random() < .5 ? 'DE' : 'TR' }; show();
    }
    const again = () => wrongs.push({ id: cur.id, at: turn + 5 });
    const face = (...n) => { const f = el('div', null, 'face'); f.append(...n); return f; };
    const word = (w, german, cls = 'word') => { const d = el('div', null, cls); paint(d, w, german); return d; };
    function verdict(ok, extra) { const p = el('p', ok ? 'Doğru' : 'Yanlış', 'verdict ' + (ok ? 'ok' : 'no')); p.setAttribute('role', 'status'); if (extra) p.append(el('span', extra)); return p; }
    function finish(w, card, showNotes) {
      const dl = el('dl'); details(w, dl); if (dl.childNodes.length) card.append(dl);
      if (showNotes && w.notes.length) { const u = el('ul', null, 'notes'); notes(w, u); card.append(el('h2', 'Notiz'), u); } card.append(asker(w));
      const n = button('Sıradaki', 'main', next); box.append(n); n.focus({ preventScroll: true });
    }
    const input = (label, onEnter) => { const i = el('input'); i.autocomplete = 'off'; i.autocapitalize = 'off'; i.spellcheck = false; i.setAttribute('autocorrect', 'off'); i.lang = 'de'; i.placeholder = label; i.setAttribute('aria-label', label); i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); onEnter(); } }; return i; };

    const SHOW = {
      artikel(w, card) {
        const q = el('div', w.word, 'word'); q.lang = 'de'; card.append(face(q, el('p', w.tr, 'ex')));
        const row = el('div', null, 'three');
        row.append(...['der', 'die', 'das'].map(a => button(a, 'art-' + a, () => {
          const ok = a === w.art; if (!ok) again(); row.remove();
          card.replaceChildren(face(verdict(ok, ok ? '' : `Senin cevabın: ${a}`), word(w, true), speaker(w), el('p', w.tr, 'ex'))); finish(w, card);
        })));
        box.append(row);
      },
      fiil(w, card) {
        const q = el('div', w.word, 'word'); q.lang = 'de'; card.append(face(q, el('p', w.tr, 'ex')));
        let aux = ''; const f = el('div', null, 'form'), row = el('div', null, 'two'), check = () => {
          const r = [[same(prat.value, w.prat), 'Präteritum', w.prat, prat.value], [sameAux(aux, w.aux), 'Hilfsverb', w.aux, aux], [same(part.value, w.part), 'Partizip II', tidy(w.part).replace(/(^|\/ )(ist|hat) /g, '$1'), part.value]], ok = r.every(x => x[0]);
          if (!ok) again(); f.remove(); go.remove();
          const t = el('ul', null, 'res'); t.append(...r.map(([o, k, right, given]) => { const li = el('li', null, o ? 'ok' : 'no'); li.append(el('small', `${k}: ${o ? 'doğru' : 'yanlış'}`), el('b', tidy(right))); if (!o) li.append(el('span', given.trim() ? 'Senin cevabın: ' + given.trim() : 'Boş bıraktın')); return li; }));
          card.replaceChildren(face(verdict(ok), q, speaker(w, [w.word, w.prat, perfekt(w)].join(', ')), el('p', w.tr, 'ex')), t);
          const dl = el('dl'), s = sentence(w.ex); dl.append(el('dt', 'Präsens'), el('dd', w.pres), el('dt', 'Perfekt'), el('dd', perfekt(w))); if (s.de) dl.append(el('dt', 'Örnek'), el('dd', w.ex)); card.append(dl, asker(w));
          const n = button('Sıradaki', 'main', next); box.append(n); n.focus({ preventScroll: true });
        };
        const prat = input('Präteritum', () => {}), part = input('Partizip II', check);
        row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Hilfsverb');
        row.append(...['haben', 'sein'].map(a => { const b = button(a, 'pick', () => { aux = a; for (const x of row.children) x.setAttribute('aria-pressed', x === b); }); b.setAttribute('aria-pressed', false); return b; }));
        f.append(prat, row, part); card.append(f);
        const go = button('Kontrol et', 'main', check); box.append(go);
      },
      zor(w, card) {
        const de = cur.dir === 'DE', q = face(word(w, de)); if (de) q.append(speaker(w));
        const m = el('div', null, 'meta'); m.append(el('span', de ? 'Deutsch → Türkisch' : 'Türkçe → Deutsch'), el('span', 'Son cevabın: ' + w.lastResult)); card.append(m, q);
        const b = button('Cevabı göster', 'main', () => {
          b.remove(); q.append(word(w, !de, 'answer word')); if (!de) q.append(speaker(w));
          const dl = el('dl'); details(w, dl); card.append(dl);
          if (w.notes.length) { const u = el('ul', null, 'notes'); notes(w, u); card.append(el('h2', 'Notiz'), u); } card.append(asker(w));
          const r = el('div', null, 'two'); r.append(button('Bilemedim', 'r0', () => { again(); next(); }), button('Bildim', 'r3', next)); box.append(r);
        });
        box.append(b);
      },
      bosluk(w, card) {
        const g = gap(w), line = open => { const p = el('p', null, 'cloze'); p.lang = 'de'; let i = 0; g.parts.forEach(x => p.append(x === null ? el(open ? 'b' : 'span', open ? g.answers[i++] : '\u00A0', open ? '' : 'blank') : x)); return p; };
        const right = g.answers.join(' '), hint = button('İpucu', 'ghost', () => { hint.replaceWith(el('p', 'İpucu: ' + g.answers.map(a => a[0] + '…').join(' '), 'ex')); });
        const check = () => {
          const ok = norm(i.value) === norm(right); if (!ok) again(); go.remove();
          card.replaceChildren(face(verdict(ok, ok ? '' : i.value.trim() ? 'Senin cevabın: ' + i.value.trim() : 'Boş bıraktın'), line(true), speaker(w, g.de), ...(g.tr ? [el('p', g.tr, 'ex')] : [])), word(w, true, 'base'), el('p', w.tr, 'ex')); finish({ ...w, ex: '' }, card);
        };
        const i = input(g.answers.length > 1 ? 'İki boşluğu sırayla yaz' : 'Boşluğa gelen kelime', check);
        card.append(face(line(false), el('p', w.tr, 'ex')), i, hint);
        const go = button('Kontrol et', 'main', check); box.append(go);
      },
    };
    function show() {
      box.replaceChildren(); const w = cur && words().get(cur.id);
      for (const b of $('exKinds').children) b.setAttribute('aria-pressed', b.dataset.k === kind);
      $('exHard').hidden = kind !== 'zor'; $('exScope').hidden = kind === 'zor';
      if (!w) {
        const d = el('div', null, 'done'), none = !pick([...words().values()], kind, opts()).length;
        d.append(el('h2', none ? 'Bu seçimde kelime yok' : 'Hepsi bitti'), el('p', none ? kind === 'zor' ? 'Son cevabı seçtiğin gibi olan kelimeler burada görünür.' : 'Yukarıdan başka bir kurs ya da kelime grubu seç.' : 'Bu gruptaki bütün kelimeleri çalıştın.'));
        if (!none) d.append(button('Baştan başla', 'main', reset)); box.append(d); return;
      }
      const card = el('div', null, 'card'); box.append(card); SHOW[kind](w, card); document.querySelector('main').scrollTop = 0;
    }
    for (const b of $('exKinds').children) b.onclick = () => { kind = b.dataset.k; set('exKind', kind); reset(); };
    for (const id of ['exKurs', 'exScope', 'exHard']) $(id).onchange = () => { set(id, $(id).value); reset(); };
    return { open() { const w = words(); if (!cur || !w.has(cur.id)) reset(); } };
  }
  return { mount, gap, sentence, same, sameAux, perfekt, norm, pick, tidy };
})();
if (typeof module !== 'undefined') module.exports = Uebung;
