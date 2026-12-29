'use strict';
/* Grid occupancy + penjana jadual (tamak + ejection/tabu).
   Kelas: ikut indeks slot kumpulan sendiri. Guru: ikut masa sebenar (minit), kerana
   setiap kumpulan boleh ada jam berbeza (contoh Tahun 1 rehat 9.25, tahun lain 10.10). */
const CORE_SUBJECTS = new Set(['BM', 'BI', 'MT']);
const KAR_MAX = 3; // had slot Pembentukan Karakter seorang guru seminggu (pengguna 16 Dis: 2-3 kali ok)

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
    this.rule = new Map(st.subjects.filter(x => (x.days && x.days.length) || x.endBy || x.last)
      .map(x => [x.id, { days: x.days && x.days.length ? new Set(x.days) : null, endBy: x.endBy ? toMin(x.endBy) : Infinity, last: !!x.last,
        prefBy: x.prefBy ? toMin(x.prefBy) : Infinity, maxAt: Number(x.maxAt) || 0, maxPeriod: x.maxPeriod || 0 }]));
    // Hari dibenarkan bagi pelajaran tertentu (cth Tasmik ikut tahun)
    this.ldays = new Map(st.lessons.filter(l => l.days && l.days.length).map(l => [l.id, new Set(l.days)]));
    // Slot terakhir setiap kelas setiap hari (untuk subjek 'waktu akhir')
    this.lastS = new Map(st.classes.map(c => [c.id, st.days.map((_, d) => Math.max(-1, ...groupDaySlots(st, c.groupId, d)))]));
    // Had waktu mengajar berturut-turut (tanpa rehat) seorang guru; 0 = tiada had
    this.maxRun = (Number(st.teachRules && st.teachRules.maxConsecutive) || 0) * 30;
    // Rehat guru (Cg Chin 23 Dis): jeda lebih pendek daripada restMin tidak dikira rehat, jadi blok masih 'bersambung' (KAR dikira)
    this.restMin = Number(st.teachRules && st.teachRules.restMin) || 0;
    // Setiap guru ada kelas setiap hari, kecuali senarai ini (Cg Chin 23 Dis). Tiada senarai = peraturan tidak digunakan
    const free = st.teachRules && st.teachRules.dailyExcept;
    this.daily = new Set(free ? st.teachers.map(t => t.id).filter(t => !free.includes(t) && this.cards.filter(c => c.teacherIds.includes(t)).length >= this.nd) : []);
    const dmax = Number(st.teachRules && st.teachRules.maxPerDay) || 0; // had umum waktu sehari seorang guru (Cg Chin 16 Dis: 8)
    this.tmax = new Map(st.teachers.map(t => [t.id, Number(t.maxPerDay) || dmax]));
    const perLesson = {};
    this.cards.forEach(c => { perLesson[c.lessonId] = (perLesson[c.lessonId] || 0) + 1; });
    this.one = onePerDay(st);
    this.cap = new Map(st.lessons.map(l => [l.id, this.one ? lessonDayCap(st, l) : Number(l.maxPerDay) || Math.ceil((perLesson[l.id] || 0) / this.nd)]));
    // Simpan waktu pagi untuk subjek berhad masa (cth PJ <= 10:10): kad lain dapat skor penalti di situ
    this.resv = new Map(); // classId|teacherId -> { days:Set|null, endBy }
    for (const c of this.cards) {
      const ru = this.rule.get(c.subjectId);
      if (ru && ru.endBy < Infinity) [...c.classIds, ...c.teacherIds].forEach(k => this.resv.set(k, ru));
    }
    this.pair = new Set(st.lessons.filter(l => l.pairPref).map(l => l.id));
    // Slot sebelum KAR: guru slot itu mengajar KAR, maksimum KAR_MAX kali seminggu. classId -> [slot setiap hari, -1 = tiada]
    this.karPrev = new Map();
    for (const [id, p] of Object.entries(st.placements || {})) {
      const c = this.cardById.get(id);
      if (c && c.subjectId === 'KAR') c.classIds.forEach(cid => {
        if (!this.karPrev.has(cid)) this.karPrev.set(cid, Array(this.nd).fill(-1));
        this.karPrev.get(cid)[p.d] = p.s - 1;
      });
    }
    // Slot terakhir bagi waktu PdP ke-n (tidak kira rehat & KAR): classId|d|n -> slot
    this.grpOf = new Map(st.classes.map(c => [c.id, c.groupId]));
    const nth = new Map();
    this.nthS = (cid, d, n) => {
      const key = cid + '|' + d + '|' + n;
      if (!nth.has(key)) {
        const c = st.classes.find(x => x.id === cid), g = st.groups.find(x => x.id === c.groupId), kp = this.karPrev.get(cid);
        let k = 0, out = Infinity;
        if (n === Infinity) { nth.set(key, Infinity); return Infinity; }
        for (const sl of groupDaySlots(st, g.id, d)) if (!g.rehat.includes(sl) && !(kp && kp[d] + 1 === sl) && ++k === n) { out = sl; break; }
        nth.set(key, out);
      }
      return nth.get(key);
    };
    this.R = new Map(); // subjek ber-maxAt: subjectId|d -> [{from,to,id,n}] (cth PJ maks 7 kelas serentak)
    this.C = new Map();    // classId|d|s -> cardId
    this.T = new Map();    // teacherId|d -> [{from,to,id}]
    this.pos = {};         // cardId -> {d,s,len,locked}
    this.lday = new Map(); // lessonId|d -> Set kad
    this.tday = new Map(); // teacherId|d -> bil. waktu
    // Had subjek sehari sekelas (Cg Chin 19 Dis): classId|d -> Map(subjectId -> bil. kad)
    const sd = st.subjDay || {};
    this.sdSkip = new Set(sd.skip || []);
    this.sdMax = new Map(st.classes.map(c => [c.id, Number((sd.max || {})[c.groupId]) || 0]));
    this.csub = new Map();
    this.span = new Map(); // cache cardId|s -> [from,to]
  }

  spanOf(card, s) {
    const k = card.id + '|' + s;
    if (!this.span.has(k)) {
      const sl = this.gslots.get(card.classIds[0]) || this.st.slots; // tanpa kelas (PI pra/PPKI): slot rujukan
      const a = sl && sl[s], b = sl && sl[s + card.len - 1];
      this.span.set(k, a && b ? [toMin(a.start), toMin(b.end)] : null);
    }
    return this.span.get(k);
  }

  /* Selang masa guru: jika kad ini waktu sebelum KAR, guru terus mengajar KAR, jadi masa KAR ditambah.
     Kad yang jadi waktu sebelum KAR bagi lebih daripada satu kelas -> null (guru tak boleh jaga dua KAR serentak). */
  teachSpan(card, d, s, sp) {
    let n = 0, end = sp[1];
    for (const cid of card.classIds) {
      const kp = this.karPrev.get(cid);
      if (!kp || kp[d] !== s + card.len - 1) continue;
      const k = this.gslots.get(cid)[kp[d] + 1];
      n++; if (k) end = Math.max(end, toMin(k.end));
    }
    return n > 1 ? null : [sp[0], end];
  }

  /* null = tidak sah; [] = kosong; [cardId..] = bertindih */
  check(card, d, s) {
    if (d < 0 || d >= this.nd || s < 0) return null;
    const sp = this.spanOf(card, s);
    if (!sp) return null;
    const ru = this.rule.get(card.subjectId);
    if (ru && ((ru.days && !ru.days.has(d)) || sp[1] > ru.endBy)) return null;
    if (this.ldays.has(card.lessonId) && !this.ldays.get(card.lessonId).has(d)) return null;
    if (ru && ru.maxPeriod && card.classIds.some(cid => s + card.len - 1 > this.nthS(cid, d, typeof ru.maxPeriod === 'object' ? ru.maxPeriod[this.grpOf.get(cid)] || Infinity : ru.maxPeriod))) return null;
    if (ru && ru.last && card.classIds.some(cid => this.lastS.get(cid)[d] !== s + card.len - 1)) return null;
    const cur = this.pos[card.id];
    const same = cur && cur.d === d;
    const conf = new Set();
    // Had sehari: kad lain pelajaran sama pada hari itu dikira bertindih (boleh ditolak keluar oleh penjana)
    const sib = [...(this.lday.get(card.lessonId + '|' + d) || [])].filter(id => id !== card.id);
    if (this.one) {
      // Sekali sehari: semua waktu pelajaran ini pada hari d mesti satu blok bersambung, tidak melebihi had
      let lo = s, hi = s + card.len - 1, tot = card.len;
      for (const id of sib) { const p = this.pos[id]; lo = Math.min(lo, p.s); hi = Math.max(hi, p.s + p.len - 1); tot += p.len; }
      const split = (this.st.lessons.find(l => l.id === card.lessonId) || {}).splitOk; // BM/BI: tak wajib bersambung
      if (sib.length && (tot > this.cap.get(card.lessonId) || (!split && hi - lo + 1 !== tot))) sib.forEach(id => conf.add(id));
    } else if (sib.length + 1 > this.cap.get(card.lessonId)) sib.forEach(id => conf.add(id));
    for (let k = 0; k < card.len; k++) {
      for (const cid of card.classIds) {
        const v = this.valid.get(cid);
        if (!v || !v[d].has(s + k)) return null;
        const o = this.C.get(cid + '|' + d + '|' + (s + k));
        if (o && o !== card.id) conf.add(o);
      }
    }
    if (ru && ru.maxAt) {
      // bilangan kelas serentak maksimum dicapai pada permulaan salah satu selang dalam sp
      const es = (this.R.get(card.subjectId + '|' + d) || []).filter(e => e.id !== card.id && e.from < sp[1] && sp[0] < e.to);
      for (const t of [sp[0], ...es.map(e => e.from).filter(f => f > sp[0])])
        if (card.classIds.length + es.filter(e => e.from <= t && t < e.to).reduce((a, e) => a + e.n, 0) > ru.maxAt) return null;
    }
    for (const cid of card.classIds) {
      const kp = this.karPrev.get(cid);
      if (!kp || kp[d] < s || kp[d] >= s + card.len) continue;
      for (const tid of card.teacherIds) {
        const others = [];
        for (const [c2, kp2] of this.karPrev) for (let d2 = 0; d2 < this.nd; d2++) {
          if ((c2 === cid && d2 === d) || kp2[d2] < 0) continue;
          const o = this.C.get(c2 + '|' + d2 + '|' + kp2[d2]);
          if (o && o !== card.id && this.cardById.get(o).teacherIds.includes(tid)) others.push(o);
        }
        if (others.length >= KAR_MAX) others.forEach(o => conf.add(o));
      }
    }
    if (!this.sdSkip.has(card.subjectId)) for (const cid of card.classIds) {
      const max = this.sdMax.get(cid), m = this.csub.get(cid + '|' + d);
      // subjek baharu hari itu melebihi had: kad subjek lain kelas itu hari itu jadi konflik (boleh dipindah penjana)
      if (max && m && !m.has(card.subjectId) && m.size + 1 > max) {
        let any = false;
        for (let k = 0, n = this.gslots.get(cid).length; k < n; k++) {
          const o = this.C.get(cid + '|' + d + '|' + k);
          const sj = o && o !== card.id && this.cardById.get(o).subjectId;
          if (sj && !this.sdSkip.has(sj) && m.get(sj) === 1 && !this.pos[o].locked) { conf.add(o); any = true; } // keluarkan kad ini = kurang satu subjek
        }
        if (!any) return null;
      }
    }
    const tsp = card.teacherIds.length ? this.teachSpan(card, d, s, sp) : sp;
    if (!tsp) return null;
    for (const tid of card.teacherIds) {
      if ((this.unav.get(tid) || []).some(u => u.d === d && u.from < tsp[1] && tsp[0] < u.to)) return null;
      const max = this.tmax.get(tid);
      const es = (this.T.get(tid + '|' + d) || []).filter(e => e.id !== card.id);
      // melebihi had sehari: kad lain guru itu hari itu jadi konflik (penjana boleh pindahkan), bukan terus ditolak
      if (max && (this.tday.get(tid + '|' + d) || 0) - (same ? card.len : 0) + card.len > max) es.forEach(e => conf.add(e.id));
      for (const e of es) if (e.from < tsp[1] && tsp[0] < e.to) conf.add(e.id);
      if (this.maxRun && this.restMin) {
        // blok tanpa rehat terlalu panjang: kad paling hujung jadi konflik sehingga blok cukup pendek
        if (tsp[1] - tsp[0] > this.maxRun) return null;
        let rest = es.filter(e => !conf.has(e.id));
        for (;;) {
          const run = this.runOf(rest, tsp, this.restMin);
          if (run[1] - run[0] <= this.maxRun) break;
          const far = tsp[0] - run[0] > run[1] - tsp[1] ? rest.find(e => e.from === run[0]) : rest.find(e => e.to === run[1]);
          conf.add(far.id); rest = rest.filter(e => e !== far);
        }
      } else if (this.maxRun && this.runLength(es, tsp) > this.maxRun + tsp[1] - sp[1]) return null; // KAR 15 min bukan 'waktu'
    }
    return [...conf];
  }

  /* Panjang blok mengajar bersambung (minit) jika selang sp ditambah */
  runLength(es, sp) { const r = this.runOf(es, sp, 1); return r[1] - r[0]; }

  /* [mula, tamat] blok yang mengandungi sp; jeda < gap minit tidak memutuskan blok */
  runOf(es, sp, gap) {
    let [a, b] = sp, grew = true;
    while (grew) {
      grew = false;
      for (const e of es) {
        if (e.from < a && e.to > a - gap) { a = e.from; grew = true; }
        if (e.to > b && e.from < b + gap) { b = e.to; grew = true; }
      }
    }
    return [a, b];
  }

  /* Hari tanpa kelas bagi guru yang wajib ada kelas setiap hari: [[teacherId, d]..] */
  idleDays() {
    const out = [];
    for (const t of this.daily) for (let d = 0; d < this.nd; d++) if (!this.tday.get(t + '|' + d)) out.push([t, d]);
    return out;
  }
  /* Kad ini satu-satunya kelas seorang guru 'wajib setiap hari' pada harinya? */
  onlyCard(id) {
    const p = this.pos[id];
    return this.cardById.get(id).teacherIds.some(t => this.daily.has(t) && this.T.get(t + '|' + p.d).length === 1);
  }

  place(card, d, s, locked) {
    if (this.pos[card.id]) this.remove(card.id);
    const sp = this.spanOf(card, s) || [0, 0], tsp = this.teachSpan(card, d, s, sp) || sp;
    for (let k = 0; k < card.len; k++) card.classIds.forEach(cid => this.C.set(cid + '|' + d + '|' + (s + k), card.id));
    card.teacherIds.forEach(tid => {
      const key = tid + '|' + d;
      if (!this.T.has(key)) this.T.set(key, []);
      this.T.get(key).push({ from: tsp[0], to: tsp[1], id: card.id });
      this.tday.set(key, (this.tday.get(key) || 0) + card.len);
    });
    this.pos[card.id] = { d, s, len: card.len, locked: !!locked };
    if (!this.sdSkip.has(card.subjectId)) card.classIds.forEach(cid => {
      const k = cid + '|' + d; if (!this.csub.has(k)) this.csub.set(k, new Map());
      const m = this.csub.get(k); m.set(card.subjectId, (m.get(card.subjectId) || 0) + 1);
    });
    const ru = this.rule.get(card.subjectId);
    if (ru && ru.maxAt) { const k = card.subjectId + '|' + d; if (!this.R.has(k)) this.R.set(k, []); this.R.get(k).push({ from: sp[0], to: sp[1], id: card.id, n: card.classIds.length }); }
    const lk = card.lessonId + '|' + d;
    if (!this.lday.has(lk)) this.lday.set(lk, new Set());
    this.lday.get(lk).add(card.id);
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
    const rk = card.subjectId + '|' + p.d;
    if (this.R.has(rk)) this.R.set(rk, this.R.get(rk).filter(e => e.id !== cardId));
    if (!this.sdSkip.has(card.subjectId)) card.classIds.forEach(cid => {
      const m = this.csub.get(cid + '|' + p.d), n = m.get(card.subjectId) - 1;
      n ? m.set(card.subjectId, n) : m.delete(card.subjectId);
    });
    const lk = card.lessonId + '|' + p.d;
    this.lday.get(lk).delete(cardId);
    delete this.pos[cardId];
  }

  /* Tambah kad sepelajaran pada hari yang sama (blok bersambung dikeluarkan bersama supaya tidak terputus) */
  withSibs(ids) {
    const out = new Set(ids);
    for (const id of ids) {
      const p = this.pos[id], c = this.cardById.get(id);
      if (!p || !c) continue;
      for (const o of this.lday.get(c.lessonId + '|' + p.d) || []) if (!this.pos[o].locked) out.add(o);
    }
    return [...out];
  }

  /* Skor lembut (lebih rendah lebih baik) */
  score(card, d, s) {
    const same = (this.lday.get(card.lessonId + '|' + d) || { size: 0 }).size;
    let sc = this.pair.has(card.lessonId) ? (same ? -6 : 0) : same * 8; // pairPref: utamakan bersambung pada hari sama
    if (CORE_SUBJECTS.has(card.subjectId)) sc += s * 0.4;
    const sp = this.spanOf(card, s);
    const ru = this.rule.get(card.subjectId);
    if (ru && sp[1] > ru.prefBy) sc += 10; // cth PJ waktu ke-4 hanya jika terpaksa
    if (!(ru && ru.endBy < Infinity)) for (const k of [...card.classIds, ...card.teacherIds]) {
      const r = this.resv.get(k);
      if (r && sp[0] < r.endBy && (!r.days || r.days.has(d))) sc += 2;
    }
    // Waktu sebelum KAR: guru terikat 15 min lagi; elakkan guru yang ada subjek pagi (cth PJ) supaya masa paginya tidak terbuang
    if (card.classIds.some(cid => { const kp = this.karPrev.get(cid); return kp && kp[d] === s + card.len - 1; })
      && card.teacherIds.some(t => this.resv.has(t))) sc += 4;
    if (!this.sdSkip.has(card.subjectId)) for (const cid of card.classIds) {
      const m = this.csub.get(cid + '|' + d), max = this.sdMax.get(cid);
      if (max && m && !m.has(card.subjectId) && m.size + 2 > max) sc += 3; // hari hampir penuh subjek: utamakan hari lain
    }
    for (const tid of card.teacherIds) {
      const es = this.T.get(tid + '|' + d) || [];
      if (!es.length && this.daily.has(tid)) sc -= 4; // hari guru masih kosong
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
  return { clashes, invalid, idle: g.idleDays() };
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
  const order = (a, b) => (nOpts.get(a.id) - weight(a)) - (nOpts.get(b.id) - weight(b));
  let queue = g.cards.filter(c => !g.pos[c.id]).sort(order);
  let failed = [];
  const tabu = new Map();
  let tries = new Map(); // kad yang asyik menolak kad lain diketepikan supaya kad lain tetap diletak
  const maxIt = opts.maxIter || 1500000; // 17 Dis: KAR guru sebelum rehat perlukan carian lebih panjang
  const total = g.cards.length;
  let it = 0;
  let best = null; // { pos, n } penempatan terbaik setakat ini
  const snap = () => { const n = Object.keys(g.pos).length - g.idleDays().length / 100; if (!best || n > best.n) best = { n, pos: g.export() }; };
  for (let round = 0; it < maxIt; round++) {
    while (queue.length && it < maxIt) {
      it++;
      const card = queue.shift();
      let free = null, freeSc = Infinity, ej = null, ejSc = Infinity;
      for (let d = 0; d < g.nd; d++) {
        for (let s = 0; s < g.maxS; s++) {
          const conf = g.check(card, d, s);
          if (!conf) continue;
          if (conf.length === 0) {
            const sc = g.score(card, d, s);
            if (sc < freeSc) { freeSc = sc; free = { d, s }; }
          } else if (!free) {
            if (conf.some(id => g.pos[id].locked)) continue;
            // Lebih suka menolak kad kecil (1 waktu, 1 kelas); blok besar/gabung sukar diletak semula
            let sc = Math.random() * 8;
            conf.forEach(id => { const o = g.cardById.get(id); sc += 6 + o.len * o.classIds.length * 4 + (g.onlyCard(id) ? 10 : 0); });
            if ((tabu.get(card.id + '@' + d + '-' + s) || 0) > it) sc += 500;
            if (sc < ejSc) { ejSc = sc; ej = { d, s, conf }; }
          }
        }
      }
      if (free) {
        g.place(card, free.d, free.s, false);
      } else if (ej && (tries.set(card.id, (tries.get(card.id) || 0) + 1), tries.get(card.id) <= 150)) {
        for (const id of (g.one ? g.withSibs(ej.conf) : ej.conf)) {
          if (!g.pos[id]) continue;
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
    snap();
    if (it >= maxIt) break;
    if (!failed.length) {
      const idle = g.idleDays();
      if (!idle.length) break;
      // Semua diletak tetapi ada guru tanpa kelas pada satu hari: pindahkan satu kad guru itu ke hari tersebut, kad lain disusun semula
      const [t, d] = idle[Math.floor(Math.random() * idle.length)], mv = [];
      for (const c of g.cards) {
        if (!c.teacherIds.includes(t) || g.pos[c.id].locked || g.onlyCard(c.id)) continue;
        for (let s = 0; s < g.maxS; s++) {
          const conf = g.check(c, d, s);
          if (conf && !conf.some(id => g.pos[id].locked)) mv.push({ c, s, conf, sc: conf.length * 3 + c.classIds.length * 3 + Math.random() * 6 });
        }
      }
      it++;
      if (!mv.length) break;
      const m = mv.reduce((a, b) => (b.sc < a.sc ? b : a));
      queue = g.withSibs(m.conf).filter(id => id !== m.c.id).map(id => { g.remove(id); return g.cardById.get(id); });
      g.place(m.c, d, m.s, false);
      tries = new Map();
      continue;
    }
    // Bongkar & susun semula: keluarkan kad (tidak berkunci) pada hari rawak bagi kelas & guru kad gagal
    const kick = new Set();
    for (const c of failed) {
      // hari rawak antara hari yang sah bagi kad itu (cth PJ bukan Isnin); bongkar hanya kad yang bertindih masa dengan slot sahnya
      const ok = [];
      for (let d = 0; d < g.nd; d++) for (let s = 0; s < g.maxS; s++) if (empty.check(c, d, s)) ok.push({ d, sp: empty.spanOf(c, s) });
      if (!ok.length) continue;
      const d = ok[Math.floor(Math.random() * ok.length)].d;
      const win = ok.filter(x => x.d === d), from = Math.min(...win.map(x => x.sp[0])), to = Math.max(...win.map(x => x.sp[1]));
      for (const [id, p] of Object.entries(g.pos)) {
        if (p.locked || p.d !== d) continue;
        const o = g.cardById.get(id), sp = g.spanOf(o, p.s);
        if (sp[1] <= from - 60 || sp[0] >= to + 60) continue;
        if (o.classIds.some(k => c.classIds.includes(k)) || o.teacherIds.some(t => c.teacherIds.includes(t))) kick.add(id);
      }
    }
    const kicked = g.one ? g.withSibs([...kick]) : [...kick];
    kicked.forEach(id => g.remove(id));
    queue = failed.concat(kicked.map(id => g.cardById.get(id))).sort(order);
    failed = [];
    tries = new Map();
  }
  if (best && best.n > Object.keys(g.pos).length - g.idleDays().length / 100) {
    for (const id of Object.keys(g.pos)) g.remove(id);
    for (const [id, p] of Object.entries(best.pos)) g.place(g.cardById.get(id), p.d, p.s, p.locked);
  }
  pairUp(g);
  const unplaced = g.cards.filter(c => !g.pos[c.id]);
  return { placements: g.export(), placed: Object.keys(g.pos).length, total, unplaced, idle: g.idleDays(), iterations: it };
}

/* Jalankan penjana secara berpotongan (tidak membekukan UI). Pulangkan { cancel } */
/* Selepas jana: cantumkan pelajaran pairPref (cth PSV 1+1) jadi 2 waktu bersambung dengan menukar tempat kad lain (1 waktu, 1 kelas) */
function pairUp(g) {
  const move = (c, d, s) => { g.remove(c.id); const conf = g.check(c, d, s); if (conf && !conf.length) { g.place(c, d, s, false); return true; } return false; };
  for (let pass = 0; pass < 3; pass++) {
    for (const lid of g.pair) {
      const ids = g.cards.filter(c => c.lessonId === lid && g.pos[c.id]).map(c => c.id);
      if (ids.length !== 2 || g.pos[ids[0]].d === g.pos[ids[1]].d) continue;
      const tryJoin = (aId, bId) => {
        const A = g.pos[aId], B = g.cardById.get(bId), bp = { ...g.pos[bId] }, cid = B.classIds[0];
        if (bp.locked) return false;
        for (const t of [A.s - 1, A.s + 1]) {
          const xId = g.C.get(cid + '|' + A.d + '|' + t);
          const X = xId && g.cardById.get(xId);
          if (!X || X.len !== 1 || X.classIds.length !== 1 || g.pos[xId].locked || g.pair.has(X.lessonId)) continue;
          const xp = { ...g.pos[xId] };
          g.remove(xId);
          if (move(B, A.d, t)) { if (move(X, bp.d, bp.s)) return true; g.remove(bId); }
          g.place(B, bp.d, bp.s, false); g.place(X, xp.d, xp.s, false);
        }
        return false;
      };
      if (tryJoin(ids[0], ids[1]) || tryJoin(ids[1], ids[0])) continue;
      // Tukar 4 hala: A,B ke dua slot bersebelahan (d,t),(d,t+1) milik kad X,Y; X,Y ke slot lama A,B
      const [A, B] = ids.map(id => g.cardById.get(id)), ap = { ...g.pos[A.id] }, bp = { ...g.pos[B.id] }, cid = A.classIds[0];
      if (ap.locked || bp.locked) continue;
      const ok1 = id => { const X = g.cardById.get(id); return X && X.len === 1 && X.classIds.length === 1 && !g.pos[id].locked && !g.pair.has(X.lessonId); };
      let done = false;
      for (let d = 0; d < g.nd && !done; d++) for (let t = 0; t + 1 < g.maxS && !done; t++) {
        const x = g.C.get(cid + '|' + d + '|' + t), y = g.C.get(cid + '|' + d + '|' + (t + 1));
        if (!x || !y || x === y || [x, y].some(id => ids.includes(id)) || !ok1(x) || !ok1(y)) continue;
        const X = g.cardById.get(x), Y = g.cardById.get(y), xp = { ...g.pos[x] }, yp = { ...g.pos[y] };
        for (const [px, py] of [[ap, bp], [bp, ap]]) {
          [A, B, X, Y].forEach(c => g.remove(c.id));
          const plan = [[A, d, t], [B, d, t + 1], [X, px.d, px.s], [Y, py.d, py.s]], put = [];
          for (const [c, dd, ss] of plan) { const cf = g.check(c, dd, ss); if (!cf || cf.length) break; g.place(c, dd, ss, false); put.push(c); }
          if (put.length === 4) { done = true; break; }
          put.forEach(c => g.remove(c.id));
          g.place(A, ap.d, ap.s, false); g.place(B, bp.d, bp.s, false); g.place(X, xp.d, xp.s, false); g.place(Y, yp.d, yp.s, false);
        }
      }
    }
  }
}

function runGenerator(st, opts, onProgress, onDone) {
  // Cuba semula dari awal jika belum lengkap (hasil rawak); pulangkan hasil terbaik
  let left = opts.retries ?? 3, best = null, gen = generateTimetable(st, opts);
  let cancelled = false;
  const step = () => {
    if (cancelled) return;
    const t0 = Date.now();
    while (Date.now() - t0 < 40) {
      const r = gen.next();
      if (r.done) {
        const val = x => x.placed - x.idle.length / 100;
        if (!best || val(r.value) > val(best)) best = r.value;
        if (val(best) === best.total || left-- <= 0) { onDone(best); return; }
        gen = generateTimetable(st, opts);
        break;
      }
      onProgress && onProgress(r.value);
    }
    setTimeout(step, 0);
  };
  setTimeout(step, 0);
  return { cancel() { cancelled = true; } };
}

if (typeof module !== 'undefined') module.exports = { Grid, generateTimetable, auditPlacements };
