'use strict';
/* Grid occupancy + penjana jadual (tamak + ejection/tabu).
   Kelas: ikut indeks slot kumpulan sendiri. Guru: ikut masa sebenar (minit), kerana
   setiap kumpulan boleh ada jam berbeza (contoh Tahun 1 rehat 9.25, tahun lain 10.10). */
const CORE_SUBJECTS = new Set(['BM', 'BI', 'MT']);

class Grid {
  constructor(st) {
    this.st = st;
    this.nd = st.days.length;
    this.cards = lessonCards(st);
    this.cardById = new Map(this.cards.map(c => [c.id, c]));
    this.valid = new Map(st.classes.map(c => [c.id, st.days.map((_, d) => new Set(groupDaySlots(st, c.groupId, d)))]));
    this.gslots = new Map(st.classes.map(c => [c.id, groupSlots(st, c.groupId)]));
    this.maxS = Math.max(...st.groups.map(g => groupSlots(st, g.id).length), st.slots.length);
    // Waktu guru tidak boleh mengajar: selang masa rujukan st.slots
    this.unav = new Map(st.teachers.map(t => [t.id, (t.unavailable || []).map(k => {
      const [d, s] = k.split('-').map(Number), x = st.slots[s];
      return x ? { d, from: toMin(x.start), to: toMin(x.end) } : null;
    }).filter(Boolean)]));
    // Peraturan subjek (cth PJ): hari dibenarkan & mesti tamat sebelum masa tertentu
    this.rule = new Map(st.subjects.filter(x => (x.days && x.days.length) || x.endBy)
      .map(x => [x.id, { days: x.days && x.days.length ? new Set(x.days) : null, endBy: x.endBy ? toMin(x.endBy) : Infinity }]));
    // Had waktu mengajar berturut-turut (tanpa rehat) seorang guru; 0 = tiada had
    this.maxRun = (Number(st.teachRules && st.teachRules.maxConsecutive) || 0) * 30;
    this.tmax = new Map(st.teachers.map(t => [t.id, Number(t.maxPerDay) || 0]));
    const perLesson = {};
    this.cards.forEach(c => { perLesson[c.lessonId] = (perLesson[c.lessonId] || 0) + 1; });
    this.cap = new Map(st.lessons.map(l => [l.id, Number(l.maxPerDay) || Math.ceil((perLesson[l.id] || 0) / this.nd)]));
    this.C = new Map();    // classId|d|s -> cardId
    this.T = new Map();    // teacherId|d -> [{from,to,id}]
    this.pos = {};         // cardId -> {d,s,len,locked}
    this.lday = new Map(); // lessonId|d -> bil. kad
    this.tday = new Map(); // teacherId|d -> bil. waktu
    this.span = new Map(); // cache cardId|s -> [from,to]
  }

  spanOf(card, s) {
    const k = card.id + '|' + s;
    if (!this.span.has(k)) {
      const sl = this.gslots.get(card.classIds[0]);
      const a = sl && sl[s], b = sl && sl[s + card.len - 1];
      this.span.set(k, a && b ? [toMin(a.start), toMin(b.end)] : null);
    }
    return this.span.get(k);
  }

  /* null = tidak sah; [] = kosong; [cardId..] = bertindih */
  check(card, d, s) {
    if (d < 0 || d >= this.nd || s < 0) return null;
    const sp = this.spanOf(card, s);
    if (!sp) return null;
    const ru = this.rule.get(card.subjectId);
    if (ru && ((ru.days && !ru.days.has(d)) || sp[1] > ru.endBy)) return null;
    const cur = this.pos[card.id];
    const same = cur && cur.d === d;
    if ((this.lday.get(card.lessonId + '|' + d) || 0) - (same ? 1 : 0) + 1 > this.cap.get(card.lessonId)) return null;
    const conf = new Set();
    for (let k = 0; k < card.len; k++) {
      for (const cid of card.classIds) {
        const v = this.valid.get(cid);
        if (!v || !v[d].has(s + k)) return null;
        const o = this.C.get(cid + '|' + d + '|' + (s + k));
        if (o && o !== card.id) conf.add(o);
      }
    }
    for (const tid of card.teacherIds) {
      if ((this.unav.get(tid) || []).some(u => u.d === d && u.from < sp[1] && sp[0] < u.to)) return null;
      const max = this.tmax.get(tid);
      if (max && (this.tday.get(tid + '|' + d) || 0) - (same ? card.len : 0) + card.len > max) return null;
      const es = (this.T.get(tid + '|' + d) || []).filter(e => e.id !== card.id);
      for (const e of es) if (e.from < sp[1] && sp[0] < e.to) conf.add(e.id);
      if (this.maxRun && this.runLength(es, sp) > this.maxRun) return null;
    }
    return [...conf];
  }

  /* Panjang blok mengajar bersambung (minit) jika selang sp ditambah */
  runLength(es, sp) {
    let a = sp[0], b = sp[1], grew = true;
    while (grew) {
      grew = false;
      for (const e of es) {
        if (e.to === a) { a = e.from; grew = true; }
        else if (e.from === b) { b = e.to; grew = true; }
      }
    }
    return b - a;
  }

  place(card, d, s, locked) {
    if (this.pos[card.id]) this.remove(card.id);
    const sp = this.spanOf(card, s) || [0, 0];
    for (let k = 0; k < card.len; k++) card.classIds.forEach(cid => this.C.set(cid + '|' + d + '|' + (s + k), card.id));
    card.teacherIds.forEach(tid => {
      const key = tid + '|' + d;
      if (!this.T.has(key)) this.T.set(key, []);
      this.T.get(key).push({ from: sp[0], to: sp[1], id: card.id });
      this.tday.set(key, (this.tday.get(key) || 0) + card.len);
    });
    this.pos[card.id] = { d, s, len: card.len, locked: !!locked };
    const lk = card.lessonId + '|' + d;
    this.lday.set(lk, (this.lday.get(lk) || 0) + 1);
  }

  remove(cardId) {
    const p = this.pos[cardId];
    const card = this.cardById.get(cardId);
    if (!p || !card) return;
    for (let k = 0; k < card.len; k++) {
      card.classIds.forEach(cid => { const key = cid + '|' + p.d + '|' + (p.s + k); if (this.C.get(key) === cardId) this.C.delete(key); });
    }
    card.teacherIds.forEach(tid => {
      const key = tid + '|' + p.d;
      this.T.set(key, (this.T.get(key) || []).filter(e => e.id !== cardId));
      this.tday.set(key, this.tday.get(key) - card.len);
    });
    const lk = card.lessonId + '|' + p.d;
    this.lday.set(lk, this.lday.get(lk) - 1);
    delete this.pos[cardId];
  }

  /* Skor lembut (lebih rendah lebih baik) */
  score(card, d, s) {
    let sc = (this.lday.get(card.lessonId + '|' + d) || 0) * 8;
    if (CORE_SUBJECTS.has(card.subjectId)) sc += s * 0.4;
    const sp = this.spanOf(card, s);
    for (const tid of card.teacherIds) {
      const es = this.T.get(tid + '|' + d) || [];
      sc += es.length * 0.5;
      if (es.length && !es.some(e => e.to === sp[0] || e.from === sp[1])) sc += 1; // masa terluang
    }
    return sc + Math.random() * 1.5;
  }

  /* Muat penempatan sedia ada (untuk paparan / semakan) tanpa semakan */
  loadAll(placements) {
    for (const [id, p] of Object.entries(placements)) {
      const c = this.cardById.get(id);
      if (c) this.place(c, p.d, p.s, p.locked);
    }
    return this;
  }

  export() {
    const out = {};
    for (const [id, p] of Object.entries(this.pos)) out[id] = { d: p.d, s: p.s, locked: p.locked, len: p.len };
    return out;
  }
}

/* Semak pertindihan & slot tidak sah pada penempatan semasa */
function auditPlacements(st) {
  const g = new Grid(st);
  const clashes = [], invalid = [];
  for (const [id, p] of Object.entries(st.placements)) {
    const c = g.cardById.get(id);
    if (!c) continue;
    const conf = g.check(c, p.d, p.s);
    if (conf === null) invalid.push(id);
    else if (conf.length) clashes.push([id, ...conf]);
    g.place(c, p.d, p.s, p.locked);
  }
  return { clashes, invalid };
}

function* generateTimetable(st, opts = {}) {
  const g = new Grid(st);
  for (const [id, p] of Object.entries(st.placements)) {
    const c = g.cardById.get(id);
    if (!c || !(p.locked || opts.keep)) continue;
    const conf = g.check(c, p.d, p.s);
    if (conf && conf.length === 0) g.place(c, p.d, p.s, !!p.locked);
  }
  // Susun: paling sedikit pilihan dahulu, kemudian paling 'besar'
  const empty = new Grid(st);
  const nOpts = new Map();
  for (const c of g.cards) {
    let n = 0;
    for (let d = 0; d < g.nd; d++) for (let s = 0; s < g.maxS; s++) if (empty.check(c, d, s)) n++;
    nOpts.set(c.id, n);
  }
  const weight = c => c.classIds.length * 3 + c.teacherIds.length * 2 + c.len * 4;
  const queue = g.cards.filter(c => !g.pos[c.id]).sort((a, b) => (nOpts.get(a.id) - weight(a)) - (nOpts.get(b.id) - weight(b)));
  const failed = [];
  const tabu = new Map();
  const tries = new Map(); // kad yang asyik menolak kad lain = kekangan mustahil; ketepikan supaya kad lain tetap diletak
  const maxIt = opts.maxIter || 60000;
  const total = g.cards.length;
  let it = 0;
  while (queue.length && it < maxIt) {
    it++;
    const card = queue.shift();
    let best = null, bestSc = Infinity, ej = null, ejSc = Infinity;
    for (let d = 0; d < g.nd; d++) {
      for (let s = 0; s < g.maxS; s++) {
        const conf = g.check(card, d, s);
        if (!conf) continue;
        if (conf.length === 0) {
          const sc = g.score(card, d, s);
          if (sc < bestSc) { bestSc = sc; best = { d, s }; }
        } else if (!best) {
          if (conf.some(id => g.pos[id].locked)) continue;
          let sc = conf.length * 10 + Math.random() * 6;
          conf.forEach(id => { sc += g.cardById.get(id).classIds.length; });
          if ((tabu.get(card.id + '@' + d + '-' + s) || 0) > it) sc += 500;
          if (sc < ejSc) { ejSc = sc; ej = { d, s, conf }; }
        }
      }
    }
    if (best) {
      g.place(card, best.d, best.s, false);
    } else if (ej && (tries.set(card.id, (tries.get(card.id) || 0) + 1), tries.get(card.id) <= 60)) {
      for (const id of ej.conf) {
        const p = g.pos[id];
        tabu.set(id + '@' + p.d + '-' + p.s, it + 40 + Math.floor(Math.random() * 40));
        g.remove(id);
        queue.unshift(g.cardById.get(id));
      }
      g.place(card, ej.d, ej.s, false);
    } else {
      failed.push(card);
    }
    if (it % 250 === 0) yield { placed: Object.keys(g.pos).length, total, it };
  }
  const unplaced = queue.concat(failed);
  return { placements: g.export(), placed: Object.keys(g.pos).length, total, unplaced, iterations: it };
}

/* Jalankan penjana secara berpotongan (tidak membekukan UI). Pulangkan { cancel } */
function runGenerator(st, opts, onProgress, onDone) {
  const gen = generateTimetable(st, opts);
  let cancelled = false;
  const step = () => {
    if (cancelled) return;
    const t0 = Date.now();
    while (Date.now() - t0 < 40) {
      const r = gen.next();
      if (r.done) { onDone(r.value); return; }
      onProgress && onProgress(r.value);
    }
    setTimeout(step, 0);
  };
  setTimeout(step, 0);
  return { cancel() { cancelled = true; } };
}

if (typeof module !== 'undefined') module.exports = { Grid, generateTimetable, auditPlacements };
