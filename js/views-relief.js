'use strict';
/* Relief (guru ganti) */
let RELIEF_DATE = null;
let RULES_OPEN = false; // kekalkan dropdown peraturan terbuka selepas paparan dilukis semula

/* Peraturan relief: [kod, wajib?, teks]. Semua aktif secara lalai; yang di-untick disimpan ikut tarikh (rec.off)
   supaya kelonggaran hari kritikal tidak terbawa ke hari lain. Guru tiada / sedang mengajar / tidak boleh waktu itu sentiasa ditolak. */
const RELIEF_RULES = [
  ['run', 1, () => `Tidak lebih ${S().teachRules.maxConsecutive} waktu bersambung tanpa rehat ${S().teachRules.restMin} minit (KAR dikira)`],
  ['day', 1, () => `Maksimum ${S().teachRules.maxPerDay} waktu sehari termasuk relief`],
  ['max', 1, () => `Maksimum ${S().reliefSettings.maxPerDay} relief sehari seorang guru`],
  ['pent', 1, () => 'GB dan 3 PK tidak diberi relief'],
  ['co', 0, () => 'Kelas berpasukan: guru yang masih ada teruskan, tiada guru ganti'],
  ['pai', 0, () => 'PI, Tasmik dan Bahasa Arab: utamakan guru PAI'],
  ['block', 0, () => 'Waktu bersambung: utamakan guru ganti yang sama'],
  ['light', 0, () => 'Utamakan guru paling kurang kelas hari itu (relief dikira)'],
  ['known', 0, () => 'Utamakan guru opsyen sama atau yang mengajar kelas itu'],
  ['fair', 0, () => 'Utamakan guru paling sedikit relief bulan ini'],
];
const RELIEF_PENTADBIR = ['t_MAHATHIR', 't_MUHAIZAM', 't_SHARIMAH', 't_SANGARA']; // GB & 3 PK
const RELIEF_PAI = ['PI', 'TS', 'BAH', 'PRA', 'PPKI'];
const isPai = t => !!t && t.subjects.includes('TS'); // guru PM / BC tidak mengajar Tasmik
const ruleOn = (rec, k) => !(rec.off || {})[k];

function reliefRec(date, create) {
  const st = S();
  if (!st.relief[date] && create) st.relief[date] = { absents: [], assign: {}, dayIdx: null, note: '' };
  return st.relief[date];
}
function reliefDay(date) {
  const rec = S().relief[date];
  if (rec && rec.dayIdx !== null && rec.dayIdx !== undefined) return rec.dayIdx;
  return S().days.findIndex(d => d.dow === parseISO(date).getDay());
}
/* Semua semakan ikut masa sebenar (minit), kerana setiap kumpulan ada jam sendiri.
   a.slots = slot rujukan (st.slots) yang dipilih pengguna */
const overlap = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;
function absentAt(rec, tid, from, to) {
  const a = rec.absents.find(x => x.tid === tid);
  return !!a && (!a.slots || a.slots.some(i => { const x = S().slots[i]; return x && overlap(from, to, toMin(x.start), toMin(x.end)); }));
}
function needSpan(st, card, s) { return cardSpan(st, { ...card, len: 1 }, s); }
const needLabel = n => hhmm(n.from) + '-' + hhmm(n.to);

function reliefNeeds(date) {
  const st = S(), rec = st.relief[date], d = reliefDay(date);
  if (!rec || d < 0) return [];
  const { list } = placedList(st);
  const out = new Map();
  for (const x of list) {
    if (x.p.d !== d) continue;
    for (let k = 0; k < x.p.len; k++) {
      const s = x.p.s + k, [from, to] = needSpan(st, x.c, s);
      const abs = x.c.teacherIds.filter(t => absentAt(rec, t, from, to));
      if (!abs.length) continue;
      if (x.c.classIds.length > 1) {
        // kelas gabung: setiap guru pegang kumpulan sendiri, jadi setiap guru tiada perlu guru ganti sendiri
        for (const t of abs) out.set(x.c.id + '|' + s + '|' + t, { key: x.c.id + '|' + s + '|' + t, card: x.c, s, from, to, absent: [t], covered: [] });
        continue;
      }
      const key = x.c.id + '|' + s, covered = ruleOn(rec, 'co') ? x.c.teacherIds.filter(t => !abs.includes(t)) : [];
      out.set(key, { key, card: x.c, s, from, to, absent: abs, covered });
    }
  }
  return [...out.values()].sort((a, b) => a.from - b.from);
}

/* Guru yang lapang; bad = peraturan wajib (yang di-tick) yang dilanggar. Yang layak (bad kosong) di atas, kemudian ikut skor */
function reliefCandidates(date, need) {
  const st = S(), rec = st.relief[date], d = reliefDay(date), on = k => ruleOn(rec, k);
  const month = date.slice(0, 7);
  const { cards, list } = placedList(st);
  const busy = {}, teachDay = {};
  const len = (c, n) => (c.subjectId === 'KAR' ? 0 : n); // KAR 15 min bukan 'waktu'
  const addBusy = (t, sp) => { if (sp) (busy[t] = busy[t] || []).push({ from: sp[0], to: sp[1] }); };
  for (const x of list) {
    if (x.p.d !== d) continue;
    for (const t of x.c.teacherIds) {
      teachDay[t] = (teachDay[t] || 0) + len(x.c, x.p.len);
      addBusy(t, cardSpan(st, x.c, x.p.s));
    }
  }
  const monthCount = {}, dayRelief = {}, beside = new Set();
  for (const [dt, r] of Object.entries(st.relief)) {
    for (const [key, tid] of Object.entries(r.assign || {})) {
      if (!tid) continue;
      if (dt.slice(0, 7) === month) monthCount[tid] = (monthCount[tid] || 0) + 1;
      if (dt === date && key !== need.key) {
        dayRelief[tid] = (dayRelief[tid] || 0) + 1;
        const [cid, s, abs] = key.split('|'), c = cards.get(cid);
        if (!c) continue;
        addBusy(tid, needSpan(st, c, Number(s)));
        teachDay[tid] = (teachDay[tid] || 0) + len(c, 1);
        if (cid === need.card.id && Math.abs(s - need.s) === 1 && (!abs || abs === need.absent[0])) beside.add(tid);
      }
    }
  }
  const max = st.reliefSettings.maxPerDay || 2, rules = st.teachRules, maxRun = (Number(rules.maxConsecutive) || 0) * 30;
  const unav = t => (t.unavailable || []).some(k => {
    const [ud, us] = k.split('-').map(Number), x = st.slots[us];
    return ud === d && x && overlap(need.from, need.to, toMin(x.start), toMin(x.end));
  });
  const needPai = RELIEF_PAI.includes(need.card.subjectId) && need.absent.some(t => isPai(teacher(t)));
  return st.teachers.filter(t => !absentAt(rec, t.id, need.from, need.to)
    && !(busy[t.id] || []).some(b => overlap(need.from, need.to, b.from, b.to)) && !unav(t))
    .map(t => {
      const bad = [], teach = teachDay[t.id] || 0, dayMax = Number(t.maxPerDay) || Number(rules.maxPerDay) || 0;
      const [a, b] = Grid.prototype.runOf(busy[t.id] || [], [need.from, need.to], Number(rules.restMin) || 1);
      if (on('run') && maxRun && b - a > maxRun) bad.push(`tiada rehat ${hhmm(a)}-${hhmm(b)}`);
      if (on('day') && dayMax && teach + len(need.card, 1) > dayMax) bad.push(`lebih ${dayMax} waktu`);
      if (on('max') && (dayRelief[t.id] || 0) >= max) bad.push(`sudah ${dayRelief[t.id]} relief`);
      if (on('pent') && RELIEF_PENTADBIR.includes(t.id)) bad.push('GB/PK');
      const knows = st.lessons.some(l => l.teacherIds.includes(t.id) && l.classIds.some(c => need.card.classIds.includes(c)));
      const same = t.subjects.includes(need.card.subjectId);
      // turutan: guru sama waktu bersambung > guru PAI > kurang kelas hari itu > relief bulan ini / kenal kelas
      const score = (on('light') ? teach * 100 : 0) + (on('fair') ? (monthCount[t.id] || 0) * 3 + (dayRelief[t.id] || 0) * 4 : 0)
        - (on('known') ? (knows ? 3 : 0) + (same ? 2 : 0) : 0)
        - (on('pai') && needPai && isPai(t) ? 1000 : 0) - (on('block') && beside.has(t.id) ? 2000 : 0);
      return { t, bad, score, month: monthCount[t.id] || 0, teach, knows, same };
    }).sort((x, y) => (x.bad.length > 0) - (y.bad.length > 0) || x.score - y.score);
}

/* Isi semua waktu yang belum ada guru ganti; pulangkan [diisi, tiada guru layak] */
function reliefAuto(date) {
  const rec = S().relief[date], needs = reliefNeeds(date).filter(n => !n.covered.length);
  let done = 0, none = 0;
  for (const n of needs) {
    if (rec.assign[n.key]) continue;
    const ok = reliefCandidates(date, n).filter(c => !c.bad.length);
    let pick = ok[0];
    // waktu bersambung: utamakan guru yang layak untuk waktu seterusnya juga
    const next = needs.find(m => m.card.id === n.card.id && m.s === n.s + 1 && m.absent[0] === n.absent[0] && !rec.assign[m.key]);
    if (pick && next && ruleOn(rec, 'block')) {
      pick = ok.find(c => {
        rec.assign[n.key] = c.t.id;
        return reliefCandidates(date, next).some(x => x.t.id === c.t.id && !x.bad.length);
      }) || pick;
    }
    if (pick) { rec.assign[n.key] = pick.t.id; done++; } else none++;
  }
  return [done, none];
}

/* Masa tiada bagi guru yang bukan sepenuh hari: '' = sepanjang hari, cth '07:40-08:40, 10:10-10:40' */
function absTime(a) {
  if (!a.slots) return '';
  const out = [];
  for (const i of [...a.slots].sort((x, y) => x - y)) {
    const x = S().slots[i], l = out[out.length - 1];
    if (!x) continue;
    if (l && l[1] === x.start) l[1] = x.end; else out.push([x.start, x.end]);
  }
  return out.map(x => x.join('-')).join(', ') || 'masa belum dipilih';
}
const absNote = a => [a.reason, absTime(a)].filter(Boolean).join(', ');

function reliefText(date) {
  const st = S(), rec = st.relief[date];
  const lines = [`*JADUAL GURU GANTI (RELIEF)*`, dateLabel(date), ''];
  lines.push('Guru tidak hadir: ' + rec.absents.map(a => `${teacher(a.tid)?.short}${absNote(a) ? ' (' + absNote(a) + ')' : ''}`).join(', '), '');
  reliefNeeds(date).forEach((n, i) => {
    const tid = rec.assign[n.key];
    lines.push(`${i + 1}) ${needLabel(n)} | ${classNames(n.card.classIds)} | ${subj(n.card.subjectId)?.code} | ${n.covered.length ? 'Diteruskan: *' + teacherShorts(n.covered) : 'Ganti: *' + (tid ? teacher(tid)?.short : 'BELUM')}* (asal: ${n.absent.map(t => teacher(t)?.short).join(', ')})`);
  });
  if (rec.note) lines.push('', rec.note);
  lines.push('', 'Terima kasih.');
  return lines.join('\n');
}

VIEWS.relief = () => {
  const st = S();
  RELIEF_DATE = RELIEF_DATE || todayISO();
  const date = RELIEF_DATE, rec = st.relief[date], d = reliefDay(date);
  const sorted = [...st.teachers].sort((a, b) => a.short.localeCompare(b.short));
  let body = '';
  if (rec && rec.absents.length) {
    const needs = reliefNeeds(date), perlu = needs.filter(n => !n.covered.length);
    const nOff = RELIEF_RULES.filter(x => !ruleOn(rec, x[0])).length;
    const tick = ([k, , txt]) => `<label class="chk rule"><input type="checkbox" ${ruleOn(rec, k) ? 'checked' : ''} data-chg="relRule" data-k="${k}"> ${esc(txt())}</label>`;
    body = `<h2>Guru tidak hadir</h2><table class="t"><tr><th>Guru</th><th>Sebab</th><th>Masa tiada</th><th></th></tr>
      ${rec.absents.map((a, i) => `<tr><td>${esc(teacher(a.tid)?.short)}</td>
        <td><input type="text" value="${esc(a.reason)}" data-chg="relReason" data-i="${i}"></td>
        <td><label class="chk"><input type="checkbox" ${a.slots ? '' : 'checked'} data-chg="relAllDay" data-i="${i}"> Sepanjang hari</label>
          ${a.slots ? `<div class="slots">${st.slots.map((x, s) => `<label class="chk"><input type="checkbox" ${a.slots.includes(s) ? 'checked' : ''} data-chg="relSlot" data-i="${i}" data-s="${s}"> ${x.start}-${x.end}</label>`).join('')}</div>
          ${a.slots.length ? '' : '<span class="warn">Tick masa guru ini tiada.</span>'}` : ''}</td>
        <td><button class="btn sm bad" data-act="relDel" data-i="${i}">Buang</button></td></tr>`).join('')}</table>
      <details class="box rules" ${RULES_OPEN ? 'open' : ''} ontoggle="RULES_OPEN = this.open">
        <summary><b>Peraturan relief</b> <span class="muted">· untuk ${dateLabel(date)} sahaja</span>${nOff ? ` <span class="warn">· ${nOff} dimatikan</span>` : ''}</summary>
        <b>Wajib</b> <span class="muted">(untick jika guru tidak mencukupi)</span>${RELIEF_RULES.filter(x => x[1]).map(tick).join('')}
        <b>Keutamaan</b>${RELIEF_RULES.filter(x => !x[1]).map(tick).join('')}
        <span class="muted">Guru yang tidak hadir atau sedang mengajar tidak akan dipilih. Selepas tukar tick, tekan "Kosongkan agihan" dan "Agih automatik" untuk agih semula.</span></details>
      <h2>Agihan guru ganti (${perlu.filter(n => rec.assign[n.key]).length}/${perlu.length})</h2>
      <div class="row"><button class="btn go" data-act="relAuto">Agih automatik</button><button class="btn" data-act="relClear">Kosongkan agihan</button>
        <button class="btn" data-act="relWA">Salin teks WhatsApp</button><button class="btn" data-act="relPrint">Cetak slip</button></div>
      <table class="t" style="margin-top:8px"><tr><th>Waktu</th><th>Kelas</th><th>Subjek</th><th>Guru asal</th><th>Guru ganti</th></tr>
      ${needs.map(n => {
        const row = td => `<tr><td>${needLabel(n)}</td><td>${esc(classNames(n.card.classIds))}</td><td>${esc(subj(n.card.subjectId)?.code)}</td>
          <td>${esc(n.absent.map(t => teacher(t)?.short).join(', '))}</td><td>${td}</td></tr>`;
        if (n.covered.length) return row(`<span class="ok">${esc(teacherShorts(n.covered))} teruskan</span>`);
        const cands = reliefCandidates(date, n), cur = rec.assign[n.key], now = cands.find(c => c.t.id === cur);
        const opt = c => `<option value="${c.t.id}" ${c.t.id === cur ? 'selected' : ''}>${esc(c.t.short)}${c.bad.length ? ' · ' + esc(c.bad.join(', ')) : ''} · relief bulan ini ${c.month} · ajar ${c.teach}${c.knows ? ' · kenal kelas' : ''}${c.same ? ' · opsyen sama' : ''}</option>`;
        const good = cands.filter(c => !c.bad.length), bad = cands.filter(c => c.bad.length);
        const extra = cur && !now ? `<option value="${cur}" selected>${esc(teacher(cur)?.short)} (bertindih!)</option>` : '';
        const note = cur && !now ? 'Bertindih atau tidak hadir' : now && now.bad.length ? 'Langgar peraturan: ' + now.bad.join(', ') : !cur && !good.length ? 'Tiada guru layak. Pilih sendiri atau untick peraturan.' : '';
        return row(`<select data-chg="relAssign" data-k="${n.key}"><option value="">– pilih –</option>${extra}${good.map(opt).join('')}
          ${bad.length ? `<optgroup label="Langgar peraturan">${bad.map(opt).join('')}</optgroup>` : ''}</select>${note ? `<br><span class="err">${esc(note)}</span>` : ''}`);
      }).join('') || '<tr><td colspan="5" class="muted">Tiada waktu mengajar untuk guru tidak hadir pada hari ini.</td></tr>'}</table>
      <p><label>Catatan <input type="text" size="60" value="${esc(rec.note || '')}" data-chg="relNote"></label></p>`;
  }
  const month = date.slice(0, 7), counts = {};
  Object.entries(st.relief).forEach(([dt, r]) => { if (dt.slice(0, 7) === month) Object.values(r.assign || {}).forEach(t => { if (t) counts[t] = (counts[t] || 0) + 1; }); });
  const report = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return `<h1>Relief (Guru Ganti)</h1>
  <div class="box row">
    <label>Tarikh <input type="date" value="${date}" data-chg="relDate"></label>
    <b>${dateLabel(date)}</b>
    <label>Ikut jadual hari <select data-chg="relDay"><option value="">auto</option>${st.days.map((x, i) => `<option value="${i}" ${rec && rec.dayIdx === i ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    ${d < 0 ? '<span class="warn">Tarikh ini bukan hari persekolahan. Pilih hari jadual.</span>' : ''}
  </div>
  <div class="box row"><select id="rel-t">${sorted.map(t => `<option value="${t.id}">${esc(t.short)} – ${esc(t.name)}</option>`).join('')}</select>
    <input type="text" id="rel-r" placeholder="Sebab (cuti sakit, kursus...)"><button class="btn pri" data-act="relAdd">+ Tambah guru tidak hadir</button></div>
  ${body}
  <h2>Laporan relief bulan ${BULAN[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}</h2>
  ${report.length ? `<table class="t" style="max-width:420px"><tr><th>Guru</th><th class="num">Bil. relief</th></tr>${report.map(([t, n]) => `<tr><td>${esc(teacher(t)?.short || t)}</td><td class="num">${n}</td></tr>`).join('')}</table>
  <p><button class="btn" data-act="relCSV">Eksport CSV bulan ini</button></p>` : '<p class="muted">Tiada relief bulan ini.</p>'}`;
};
CHG.relDate = el => { RELIEF_DATE = el.value || todayISO(); App.render(); };
CHG.relDay = el => Store.commit(() => { reliefRec(RELIEF_DATE, true).dayIdx = el.value === '' ? null : Number(el.value); });
ACTS.relAdd = () => {
  const tid = $('#rel-t').value;
  Store.commit(() => {
    const rec = reliefRec(RELIEF_DATE, true);
    if (!rec.absents.some(a => a.tid === tid)) rec.absents.push({ tid, reason: $('#rel-r').value.trim(), slots: null });
    pruneAssign();
  });
};
CHG.relReason = el => Store.commit(() => { reliefRec(RELIEF_DATE).absents[el.dataset.i].reason = el.value; });
CHG.relAllDay = el => Store.commit(() => { reliefRec(RELIEF_DATE).absents[el.dataset.i].slots = el.checked ? null : []; pruneAssign(); });
CHG.relSlot = el => Store.commit(() => {
  const a = reliefRec(RELIEF_DATE).absents[el.dataset.i], s = Number(el.dataset.s);
  a.slots = el.checked ? [...a.slots, s].sort((x, y) => x - y) : a.slots.filter(x => x !== s);
  pruneAssign();
});
CHG.relRule = el => Store.commit(() => {
  const rec = reliefRec(RELIEF_DATE);
  rec.off = { ...rec.off, [el.dataset.k]: !el.checked };
  pruneAssign();
});
ACTS.relDel = el => Store.commit(() => { reliefRec(RELIEF_DATE).absents.splice(Number(el.dataset.i), 1); pruneAssign(); });
CHG.relAssign = el => Store.commit(() => { const r = reliefRec(RELIEF_DATE); if (el.value) r.assign[el.dataset.k] = el.value; else delete r.assign[el.dataset.k]; });
CHG.relNote = el => Store.commit(() => { reliefRec(RELIEF_DATE).note = el.value; });
function pruneAssign() {
  const rec = reliefRec(RELIEF_DATE), needs = new Map(reliefNeeds(RELIEF_DATE).filter(n => !n.covered.length).map(n => [n.key, n]));
  for (const [k, tid] of Object.entries(rec.assign)) {
    const n = needs.get(k);
    if (!n || absentAt(rec, tid, n.from, n.to)) delete rec.assign[k]; // guru ganti sendiri tidak hadir
  }
}
ACTS.relAuto = () => {
  let r;
  Store.commit(() => { pruneAssign(); r = reliefAuto(RELIEF_DATE); });
  if (r[1]) toast(`${r[0]} waktu diagihkan. ${r[1]} waktu tiada guru layak: pilih sendiri atau untick peraturan.`, 'err');
  else toast(r[0] + ' waktu diagihkan', 'ok');
};
ACTS.relClear = () => Store.commit(() => { reliefRec(RELIEF_DATE).assign = {}; });
ACTS.relWA = () => {
  Store.commit(pruneAssign);
  const txt = reliefText(RELIEF_DATE);
  navigator.clipboard.writeText(txt).then(() => toast('Teks disalin. Tampal dalam WhatsApp / Telegram.', 'ok'))
    .catch(() => openModal('Teks relief', `<textarea style="width:100%;height:300px">${esc(txt)}</textarea>`));
};
ACTS.relPrint = () => {
  Store.commit(pruneAssign);
  const st = S(), rec = reliefRec(RELIEF_DATE);
  let from = null, band = 1; // jalur warna berselang ikut masa mula
  const rows = reliefNeeds(RELIEF_DATE).map(n => `<tr class="${n.from !== from && (from = n.from, band ^= 1), band ? 'band' : ''}"><td>${needLabel(n)}</td><td>${esc(classNames(n.card.classIds))}</td><td>${esc(subj(n.card.subjectId)?.code)}</td>
    <td>${esc(n.absent.map(t => teacher(t)?.short).join(', '))}</td><td><b>${esc(n.covered.length ? teacherShorts(n.covered) + ' (teruskan)' : teacher(rec.assign[n.key])?.name || '')}</b></td><td></td></tr>`).join('');
  printPages(`<div class="page"><h2>Jadual Guru Ganti (Relief)</h2><div>${esc(st.school.name)} · ${dateLabel(RELIEF_DATE)}</div>
    <p>Guru tidak hadir: ${rec.absents.map(a => esc(teacher(a.tid)?.name) + (absNote(a) ? ' (' + esc(absNote(a)) + ')' : '')).join('; ')}</p>
    <table class="t slip"><thead><tr><th>Masa</th><th>Kelas</th><th>Subjek</th><th>Guru asal</th><th>Guru ganti</th><th>Tandatangan</th></tr></thead><tbody>${rows}</tbody></table>
    ${rec.note ? `<p>${esc(rec.note)}</p>` : ''}</div>`);
};
ACTS.relCSV = () => {
  const st = S(), month = RELIEF_DATE.slice(0, 7), rows = [['Tarikh', 'Waktu', 'Kelas', 'Subjek', 'Guru asal', 'Guru ganti']];
  const cards = new Map(lessonCards(st).map(c => [c.id, c]));
  Object.entries(st.relief).filter(([dt]) => dt.slice(0, 7) === month).sort().forEach(([dt, r]) => {
    Object.entries(r.assign).forEach(([key, tid]) => {
      const [cid, s] = key.split('|'), c = cards.get(cid);
      if (c) rows.push([dt, Number(s) + 1, classNames(c.classIds), subj(c.subjectId)?.code, teacherShorts(c.teacherIds), teacher(tid)?.short]);
    });
  });
  download(`relief-${month}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
};
