'use strict';
/* Paparan jadual (kelas / guru / induk), seret & lepas, penjana, cetak */
const TT = { mode: 'class', id: null, master: 'teacher', sel: null };

function placedList(st) {
  const cards = new Map(lessonCards(st).map(c => [c.id, c]));
  const list = [];
  for (const [id, p] of Object.entries(st.placements)) { const c = cards.get(id); if (c) list.push({ c, p }); }
  // Pembentukan Karakter: guru = guru waktu sebelumnya (kelas & hari sama). Dikira semasa papar, bukan semasa jana,
  // supaya sentiasa ikut jadual terkini walaupun kad dipindah.
  const kar = karAssign(st, list);
  for (const x of list) if (kar.has(x.c.id)) x.c = { ...x.c, ...kar.get(x.c.id) };
  return { cards, list };
}
// KAR_MAX (had KAR seorang guru seminggu) ditakrif dalam solver.js
/* Agih guru KAR: guru waktu sebelumnya dahulu; jika dia sudah KAR_MAX kali, beri kepada guru lain yang
   mengajar kelas itu pada hari sama (paling sedikit KAR, waktu paling hampir) dan tidak sibuk ketika itu. */
function karAssign(st, list) {
  const kars = list.filter(x => x.c.subjectId === 'KAR');
  const lessons = list.filter(x => x.c.subjectId !== 'KAR');
  const span = x => cardSpan(st, x.c, x.p.s) || [0, 0];
  const count = {}, out = new Map(), busy = []; // busy: [tid, d, mula, tamat] bagi KAR yang sudah diberi
  const free = (tid, x) => {
    const [a, b] = span(x);
    return !lessons.some(y => y.p.d === x.p.d && y.c.teacherIds.includes(tid) && (([c, e]) => c < b && a < e)(span(y)))
      && !busy.some(([t, d, c, e]) => t === tid && d === x.p.d && c < b && a < e);
  };
  const give = (x, tids, prev, sebab) => {
    tids.forEach(t => { count[t] = (count[t] || 0) + 1; busy.push([t, x.p.d, ...span(x)]); });
    out.set(x.c.id, { teacherIds: tids, prevSubject: prev?.c.subjectId, karSebab: sebab });
  };
  // Slot yang guru sebelumnya paling banyak diminta diproses kemudian, supaya gurunya diagih adil
  const prevOf = new Map(kars.map(x => [x, karPrev(lessons, x)]));
  const demand = {};
  prevOf.forEach(p => p && p.c.teacherIds.forEach(t => { demand[t] = (demand[t] || 0) + 1; }));
  const order = [...kars].sort((a, b) => {
    const da = Math.max(0, ...(prevOf.get(a)?.c.teacherIds || []).map(t => demand[t])), db = Math.max(0, ...(prevOf.get(b)?.c.teacherIds || []).map(t => demand[t]));
    return da - db || a.p.d - b.p.d;
  });
  const ok = t => (count[t] || 0) < KAR_MAX;
  for (const x of order) {
    const prev = prevOf.get(x), cid = x.c.classIds[0];
    if (prev && prev.c.teacherIds.every(t => ok(t) && free(t, x))) { give(x, prev.c.teacherIds, prev, ''); continue; }
    // Pengganti (seorang), ikut keutamaan: guru waktu sebelumnya (jika bergabung) -> guru kelas ini hari itu
    // (waktu paling hampir) -> guru kelas -> guru lain yang mengajar kelas ini. Dalam setiap peringkat: KAR paling sedikit.
    const hariIni = lessons.filter(y => y.p.d === x.p.d && y.c.classIds.includes(cid)).sort((a, b) => Math.abs(a.p.s - x.p.s) - Math.abs(b.p.s - x.p.s));
    const peringkat = [
      prev ? prev.c.teacherIds : [],
      hariIni.flatMap(y => y.c.teacherIds),
      [klass(cid)?.classTeacher].filter(Boolean),
      lessons.filter(y => y.c.classIds.includes(cid)).flatMap(y => y.c.teacherIds),
    ];
    let pilih = null;
    for (const tids of peringkat) {
      const sah = [...new Set(tids)].filter(t => ok(t) && free(t, x));
      if (sah.length) { pilih = sah.sort((a, b) => (count[a] || 0) - (count[b] || 0))[0]; break; }
    }
    if (pilih) give(x, [pilih], hariIni.find(y => y.c.teacherIds.includes(pilih)) || null, 'ganti');
    else give(x, [], prev, 'lebih'); // tiada guru sah: biar kosong supaya pentadbir isi sendiri
  }
  return out;
}
function karPrev(list, x) {
  const s = x.p.s - 1;
  return list.find(y => y !== x && y.c.subjectId !== 'KAR' && y.p.d === x.p.d && y.c.classIds.includes(x.c.classIds[0]) && y.p.s <= s && s < y.p.s + y.p.len);
}
/* Jadual Pembentukan Karakter: kelas x hari -> guru (subjek sebelumnya) */
function karakterTable(st) {
  const { list } = placedList(st);
  const kar = list.filter(x => x.c.subjectId === 'KAR');
  const cls = st.classes.filter(c => kar.some(x => x.c.classIds.includes(c.id)));
  if (!cls.length) return '<p class="muted">Tiada slot Pembentukan Karakter.</p>';
  const head = `<tr><th>Kelas</th>${st.days.map(d => `<th>${esc(d.name)}</th>`).join('')}</tr>`;
  const rows = cls.map(c => `<tr><th class="name">${esc(c.name)}</th>${st.days.map((_, d) => {
    const x = kar.find(k => k.p.d === d && k.c.classIds.includes(c.id));
    if (!x) return '<td></td>';
    const t = x.c.teacherIds.length ? teacherShorts(x.c.teacherIds) : '–';
    const sb = esc(subj(x.c.prevSubject)?.code || x.c.prevSubject || '');
    const nota = x.c.karSebab === 'ganti' ? `<span class="muted">ganti${sb ? ' · guru ' + sb : ''} (had ${KAR_MAX})</span>`
      : x.c.karSebab === 'lebih' ? `<span class="err">tiada guru lapang</span>`
      : x.c.prevSubject ? `<span class="muted">selepas ${sb}</span>` : '<span class="err">tiada waktu sebelum</span>';
    return `<td><b>${esc(t)}</b><br>${nota}</td>`;
  }).join('')}</tr>`).join('');
  return `<table class="tt kar">${head}${rows}</table>`;
}

function clashIds(st) { return new Set(auditPlacements(st).clashes.flat()); }

function cardHtml(x, kind, clash, note) {
  const sb = subj(x.c.subjectId) || { code: '?', color: '#ddd' };
  const other = kind === 'class' ? teacherShorts(x.c.teacherIds) : classNames(x.c.classIds);
  return `<div class="card ${TT.sel === x.c.id ? 'sel' : ''} ${clash ? 'clash' : ''}" style="background:${sb.color}" draggable="${!JADUAL_DIKUNCI}" data-card="${x.c.id}" data-act="ttSel" title="${esc(sb.name + ' · ' + classNames(x.c.classIds) + ' · ' + teacherShorts(x.c.teacherIds))}">
    <div class="s">${esc(sb.code)}${x.c.label ? ` <span style="font-weight:400">${esc(x.c.label)}</span>` : ''}${x.p.locked ? ' <span class="lockico">🔒</span>' : ''}</div><div class="x">${esc(other)}</div>${note ? `<div class="note">${esc(note)}</div>` : ''}</div>`;
}

/* Kedudukan paparan: kelas = slot kumpulan sendiri; guru = slot rujukan (ikut masa) */
const dispS = (st, kind, c, s) => (kind === 'teacher' ? stdSlotOf(st, c, s) : s);
function moveTargets(st, cardId, kind) {
  const g = new Grid(st);
  const pl = { ...st.placements };
  delete pl[cardId];
  g.loadAll(pl);
  const card = g.cardById.get(cardId), out = {};
  if (!card) return out;
  for (let d = 0; d < g.nd; d++) for (let s = 0; s < g.maxS; s++) {
    const conf = g.check(card, d, s);
    if (conf) out[d + '-' + dispS(st, kind, card, s)] = conf.length ? 'bad' : 'ok';
  }
  return out;
}

function entityGrid(kind, id, interactive, vertical) {
  const st = S();
  const { list } = placedList(st);
  const mine = list.filter(x => (kind === 'class' ? x.c.classIds : x.c.teacherIds).includes(id));
  const start = {}, cover = {};
  mine.forEach(x => {
    const s0 = dispS(st, kind, x.c, x.p.s);
    (start[x.p.d + '-' + s0] = start[x.p.d + '-' + s0] || []).push(x);
    for (let k = 1; k < x.p.len; k++) cover[x.p.d + '-' + (s0 + k)] = true;
  });
  const g = kind === 'class' ? group(klass(id)?.groupId) : null;
  const slots = g ? groupSlots(st, g.id) : st.slots;
  const clash = interactive ? clashIds(st) : new Set();
  const tg = interactive && TT.sel ? moveTargets(st, TT.sel, kind) : {};
  // Paparan guru: tunjuk masa sebenar jika kad ikut jam kumpulan lain (contoh Tahun 1)
  const noteOf = x => {
    if (kind === 'class') return x.c.subjectId === 'KAR' ? '15 min' : '';
    const real = cardTimeLabel(st, x.c, x.p.s), s0 = dispS(st, kind, x.c, x.p.s);
    return real === st.slots[s0].start + '-' + st.slots[s0 + x.p.len - 1].end ? '' : real;
  };
  // Kira petak setiap hari dahulu, kemudian lukis mendatar (desktop) atau menegak (telefon)
  const cell = st.days.map((_, d) => {
    const valid = g ? new Set(groupDaySlots(st, g.id, d)) : null;
    const last = g ? Math.max(...groupDaySlots(st, g.id, d), -1) : 0;
    return slots.map((__, s) => {
      const key = d + '-' + s;
      const t = tg[key] ? ' tgt-' + tg[key] : '';
      const at = `data-d="${d}" data-s="${s}" data-act="ttCell"`;
      if (start[key]) {
        const len = Math.max(...start[key].map(x => x.p.len));
        return { span: len, html: (sp) => `<td class="cell${t}" ${sp}="${len}" ${at}>${start[key].map(x => cardHtml(x, kind, clash.has(x.c.id) || start[key].length > 1, noteOf(x))).join('')}</td>` };
      }
      if (cover[key]) return null;
      if (g && g.rehat.includes(s) && s < last) return { html: () => `<td class="rehat">REHAT</td>` };
      if (valid && !valid.has(s)) return { html: () => `<td class="off"></td>` };
      return { html: () => `<td class="cell${t}" ${at}></td>` };
    });
  });
  const time = (x, i) => `${i + 1}<br><span class="muted" style="font-weight:400">${x.start.replace(/^0/, '')}-${x.end.replace(/^0/, '')}</span>`;
  if (vertical) {
    const head = `<tr><th class="day"></th>${st.days.map(day => `<th>${esc(day.name.slice(0, 3))}</th>`).join('')}</tr>`;
    const rows = slots.map((x, s) => `<tr><th class="day">${time(x, s)}</th>${st.days.map((_, d) => cell[d][s] ? cell[d][s].html('rowspan') : '').join('')}</tr>`).join('');
    return `<table class="tt vert">${head}${rows}</table>`;
  }
  const head = `<tr><th class="day"></th>${slots.map((x, i) => `<th>${time(x, i)}</th>`).join('')}</tr>`;
  const rows = st.days.map((day, d) => `<tr><th class="day">${esc(day.name)}</th>${cell[d].map(c => (c ? c.html('colspan') : '')).join('')}</tr>`).join('');
  // lebar tetap: table-layout:fixed perlu lebar jadual, jika tidak lajur ikut isi
  const cols = `<colgroup><col style="width:70px">${slots.map(() => '<col style="width:78px">').join('')}</colgroup>`;
  return `<table class="tt" style="width:${70 + 78 * slots.length}px">${cols}${head}${rows}</table>`;
}

const isPhone = () => window.matchMedia('(max-width: 700px)').matches;

function masterGrid(kind) {
  const st = S();
  const { list } = placedList(st);
  const ents = kind === 'teacher' ? [...st.teachers].sort((a, b) => a.short.localeCompare(b.short)) : st.classes;
  const head1 = `<tr><th></th>${st.days.map(d => `<th colspan="${st.slots.length}">${esc(d.name)}</th>`).join('')}</tr>`;
  const head2 = `<tr><th>${kind === 'teacher' ? 'Guru' : 'Kelas'}</th>${st.days.map(() => st.slots.map((_, i) => `<th>${i + 1}</th>`).join('')).join('')}</tr>`;
  const rows = ents.map(e => {
    const at = {};
    list.forEach(x => {
      if (!(kind === 'teacher' ? x.c.teacherIds : x.c.classIds).includes(e.id)) return;
      const s0 = dispS(st, kind, x.c, x.p.s);
      for (let k = 0; k < x.p.len; k++) at[x.p.d + '-' + (s0 + k)] = x;
    });
    const cells = st.days.map((_, d) => st.slots.map((__, s) => {
      const x = at[d + '-' + s];
      if (!x) return '<td></td>';
      const sb = subj(x.c.subjectId) || { code: '?', color: '#ddd' };
      const txt = kind === 'teacher' ? classNames(x.c.classIds).replace('Semua kelas', 'PH').replace(' ', '') || sb.code : sb.code;
      return `<td title="${esc(sb.code + ' ' + classNames(x.c.classIds))}"><div style="background:${sb.color}">${esc(txt)}</div></td>`;
    }).join('')).join('');
    const label = kind === 'teacher' ? e.short : e.name;
    return `<tr><th class="name"><a href="#" data-act="ttOpen" data-k="${kind}" data-id="${e.id}">${esc(label)}</a></th>${cells}</tr>`;
  }).join('');
  return `<table class="tt master">${head1}${head2}${rows}</table>`;
}

VIEWS.tt = () => {
  const st = S();
  const cards = lessonCards(st);
  const placed = cards.filter(c => st.placements[c.id]).length;
  if (TT.mode === 'class' && !klass(TT.id)) TT.id = st.classes[0]?.id;
  if (TT.mode === 'teacher' && !teacher(TT.id)) TT.id = [...st.teachers].sort((a, b) => a.short.localeCompare(b.short))[0]?.id;
  const au = auditPlacements(st), nClash = au.clashes.length, nInvalid = au.invalid.length;
  let picker = '', body = '';
  if (TT.mode === 'master') {
    picker = `<select data-chg="ttMaster"><option value="teacher" ${TT.master === 'teacher' ? 'selected' : ''}>Induk mengikut guru</option><option value="class" ${TT.master === 'class' ? 'selected' : ''}>Induk mengikut kelas</option></select>`;
    body = `<div class="scroll">${masterGrid(TT.master)}</div>`;
  } else {
    const ents = TT.mode === 'class' ? st.classes.map(c => [c.id, c.name]) : [...st.teachers].sort((a, b) => a.short.localeCompare(b.short)).map(t => [t.id, t.short + ' – ' + t.name]);
    picker = `<select data-chg="ttPick">${ents.map(([id, n]) => `<option value="${id}" ${id === TT.id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    if (TT.id) {
      const mineUnplaced = cards.filter(c => !st.placements[c.id] && (TT.mode === 'class' ? c.classIds : c.teacherIds).includes(TT.id));
      const info = TT.mode === 'class'
        ? `Guru kelas: ${esc(teacher(klass(TT.id).classTeacher)?.short || '–')} · ${classLoad(TT.id)} waktu`
        : `Beban: ${teacherLoad(TT.id)} waktu seminggu`;
      body = `<p class="muted">${info}</p>${selBar()}<div class="scroll">${entityGrid(TT.mode, TT.id, true, isPhone())}</div>
        <div class="box unplaced"><b>Belum diletak (${mineUnplaced.length})</b><br>
        ${mineUnplaced.map(c => cardHtml({ c, p: { locked: false } }, TT.mode, false)).join('') || '<span class="muted">Tiada</span>'}</div>
        ${JADUAL_DIKUNCI ? '' : '<p class="muted">Klik kad untuk memilih, kemudian klik petak hijau untuk memindah (atau seret &amp; lepas). Petak kuning bertindih: anda akan ditanya sama ada kad lain dikeluarkan.</p>'}`;
    }
  }
  return `<h1>Jadual Waktu</h1>
  <p class="muted">${placed}/${cards.length} kad diletak ${placed === cards.length ? '· lengkap ✓' : ''} ${nClash ? `· <span class="err">${nClash} pertindihan</span>` : ''}
    ${nInvalid ? `· <span class="err">${nInvalid} kad melanggar peraturan (hari/masa subjek, waktu berturut guru, rehat). Tekan Jana Automatik.</span>` : ''}</p>
  <div class="row">
    <button class="btn ${TT.mode === 'class' ? 'on' : ''}" data-act="ttMode" data-m="class">Kelas</button>
    <button class="btn ${TT.mode === 'teacher' ? 'on' : ''}" data-act="ttMode" data-m="teacher">Guru</button>
    <button class="btn ${TT.mode === 'master' ? 'on' : ''}" data-act="ttMode" data-m="master">Induk</button>
    ${picker}
    ${JADUAL_DIKUNCI ? '<b>🔒 Jadual dikunci</b>' : `<button class="btn go" data-act="generate">⚡ Jana Automatik</button>
    <button class="btn" data-act="clearTT">Kosongkan</button>`}
  </div>${body}
  <div class="box"><b>Jadual Pembentukan Karakter</b> <span class="muted">· guru waktu sebelumnya mengambil slot, maksimum ${KAR_MAX} kali seminggu setiap guru (dikemas kini automatik)</span>
    <div class="scroll" style="margin-top:8px">${karakterTable(st)}</div></div>`;
};

function selBar() {
  if (!TT.sel) return '';
  const st = S();
  const c = lessonCards(st).find(x => x.id === TT.sel);
  if (!c) { TT.sel = null; return ''; }
  const p = st.placements[c.id];
  return `<div class="box row"><b>Dipilih:</b> ${esc(subj(c.subjectId)?.code)} · ${esc(classNames(c.classIds))} · ${esc(teacherShorts(c.teacherIds))} ${c.len > 1 ? '(berganda)' : ''}
    <span class="grow"></span>
    ${p ? `<button class="btn sm" data-act="ttLock">${p.locked ? 'Buka kunci' : 'Kunci'}</button><button class="btn sm" data-act="ttUnplace">Keluarkan</button>` : ''}
    <button class="btn sm" data-act="ttDesel">Batal pilih</button></div>`;
}

ACTS.ttMode = el => { TT.mode = el.dataset.m; TT.sel = null; TT.id = null; App.render(); };
CHG.ttPick = el => { TT.id = el.value; TT.sel = null; App.render(); };
CHG.ttMaster = el => { TT.master = el.value; App.render(); };
ACTS.ttOpen = (el, ev) => { ev.preventDefault(); TT.mode = el.dataset.k; TT.id = el.dataset.id; App.render(); };
ACTS.ttSel = el => { TT.sel = TT.sel === el.dataset.card ? null : el.dataset.card; App.render(); };
ACTS.ttDesel = () => { TT.sel = null; App.render(); };
ACTS.ttLock = () => Store.commit(st => { const p = st.placements[TT.sel]; if (p) p.locked = !p.locked; });
ACTS.ttUnplace = () => { const id = TT.sel; TT.sel = null; Store.commit(st => { delete st.placements[id]; }); };
ACTS.ttCell = el => {
  const s = Number(el.dataset.s), card = TT.sel && lessonCards(S()).find(c => c.id === TT.sel);
  ttMoveTo(Number(el.dataset.d), TT.mode === 'teacher' && card ? cardSlotFromStd(S(), card, s) : s);
};

function ttMoveTo(d, s) {
  const id = TT.sel;
  if (!id) return;
  const st = S();
  const g = new Grid(st);
  const pl = { ...st.placements };
  delete pl[id];
  g.loadAll(pl);
  const card = g.cardById.get(id);
  const conf = g.check(card, d, s);
  if (!conf) return toast('Slot tidak sah untuk kad ini (rehat, luar waktu, guru tidak boleh, atau had sehari).', 'err');
  if (conf.length) {
    if (conf.some(x => st.placements[x]?.locked)) return toast('Bertindih dengan kad berkunci.', 'err');
    if (!confirm(`Bertindih dengan ${conf.length} kad. Keluarkan kad itu dan letak kad ini di sini?`)) return;
  }
  TT.sel = null;
  Store.commit(st2 => {
    conf.forEach(x => delete st2.placements[x]);
    st2.placements[id] = { d, s, locked: !!st2.placements[id]?.locked, len: card.len };
  });
}

/* ---------- Penjana ---------- */
let GEN_RUN = null;
ACTS.generate = () => {
  openModal('Jana Jadual Automatik', `
    <p>Penjana meletakkan semua kad tanpa pertindihan guru/kelas, mengikut rehat, waktu guru tidak boleh mengajar, had subjek sehari dan kad berkunci.</p>
    <label class="chk"><input type="checkbox" id="g-keep"> Kekalkan penempatan sedia ada (hanya isi yang belum diletak)</label><br>
    <label>Had lelaran <input type="number" id="g-max" value="1500000" style="width:100px"></label>
    <div class="progress" style="margin-top:12px"><div id="g-bar"></div></div><p id="g-msg" class="muted"></p>`,
    `<button class="btn" data-act="genCancel">Tutup</button><button class="btn go" id="g-run" data-act="genRun">Mula</button>`);
};
ACTS.genRun = () => {
  $('#g-run').disabled = true;
  const st = S();
  const t0 = Date.now();
  GEN_RUN = runGenerator(st, { keep: $('#g-keep').checked, maxIter: Number($('#g-max').value) || 1500000 }, pr => {
    $('#g-bar').style.width = (pr.placed / pr.total * 100) + '%';
    $('#g-msg').textContent = `${pr.placed}/${pr.total} kad · lelaran ${pr.it}`;
  }, res => {
    GEN_RUN = null;
    Store.commit(s => { s.placements = res.placements; });
    closeModal();
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    if (res.placed === res.total && res.idle.length) toast(`Semua kad diletak, tetapi ada guru tanpa kelas sehari: ${res.idle.map(([t, d]) => st.teachers.find(x => x.id === t).short + ' ' + st.days[d].name).join(', ')}. Cuba jana lagi.`, 'err');
    else if (res.placed === res.total) toast(`Siap: ${res.placed}/${res.total} kad diletak (${sec} s)`, 'ok');
    else toast(`${res.placed}/${res.total} kad diletak. ${res.total - res.placed} belum: semak kekangan atau cuba lagi.`, 'err');
  });
};
ACTS.genCancel = () => { if (GEN_RUN) { GEN_RUN.cancel(); GEN_RUN = null; toast('Dibatalkan'); } closeModal(); };

if (JADUAL_DIKUNCI) for (const k of ['generate', 'genRun', 'clearTT', 'ttSel', 'ttLock', 'ttUnplace']) ACTS[k] = () => toast('Jadual dikunci. Tidak boleh dijana atau diubah.', 'err');

/* ---------- Cetak ---------- */
function printPages(html) {
  $('#print-area').innerHTML = html;
  setTimeout(() => window.print(), 50);
}
function printTimetables(kind, ids) {
  const st = S();
  printPages(ids.map(id => {
    const title = kind === 'class'
      ? `Jadual Waktu Kelas ${esc(klass(id).name)} <span style="font-weight:400">· Guru kelas: ${esc(teacher(klass(id).classTeacher)?.name || '-')}</span>`
      : `Jadual Waktu ${esc(teacher(id).name)} (${esc(teacher(id).short)}) <span style="font-weight:400">· ${teacherLoad(id)} waktu seminggu</span>`;
    return `<div class="page"><h2>${title}</h2><div class="muted">${esc(st.school.name)} · ${st.school.year}</div>${entityGrid(kind, id, false)}</div>`;
  }).join(''));
}
function printMaster(kind) {
  const st = S();
  printPages(`<div class="page"><h2>Jadual Induk (${kind === 'teacher' ? 'Guru' : 'Kelas'})</h2><div class="muted">${esc(st.school.name)} · ${st.school.year}</div>${masterGrid(kind)}</div>`);
}

VIEWS.print = () => {
  const st = S();
  return `<h1>Cetak</h1><p class="muted">Cetakan A4 melintang, satu jadual satu halaman. Dalam dialog cetak, hidupkan "Background graphics" untuk warna.</p>
  <div class="box row">
    <button class="btn pri" data-act="prAll" data-k="class">Semua jadual kelas</button>
    <button class="btn pri" data-act="prAll" data-k="teacher">Semua jadual guru</button>
    <button class="btn" data-act="prMaster" data-k="teacher">Jadual induk guru</button>
    <button class="btn" data-act="prMaster" data-k="class">Jadual induk kelas</button>
    <button class="btn" data-act="prKar">Jadual pembentukan karakter</button>
  </div>
  <div class="box row">
    <select id="pr-one">${st.classes.map(c => `<option value="class|${c.id}">Kelas ${esc(c.name)}</option>`).join('')}
      ${[...st.teachers].sort((a, b) => a.short.localeCompare(b.short)).map(t => `<option value="teacher|${t.id}">Guru ${esc(t.short)}</option>`).join('')}</select>
    <button class="btn" data-act="prOne">Cetak satu</button>
  </div>`;
};
ACTS.prAll = el => {
  const st = S();
  printTimetables(el.dataset.k, el.dataset.k === 'class' ? st.classes.map(c => c.id)
    : [...st.teachers].sort((a, b) => a.short.localeCompare(b.short)).filter(t => teacherLoad(t.id)).map(t => t.id));
};
ACTS.prMaster = el => printMaster(el.dataset.k);
ACTS.prKar = () => { const st = S(); printPages(`<div class="page"><h2>Jadual Pembentukan Karakter</h2><div class="muted">${esc(st.school.name)} · ${st.school.year} · guru waktu sebelumnya mengambil slot, maksimum ${KAR_MAX} kali seminggu</div>${karakterTable(st)}</div>`); };
ACTS.prOne = () => { const [k, id] = $('#pr-one').value.split('|'); printTimetables(k, [id]); };
