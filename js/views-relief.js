'use strict';
/* Relief (guru ganti) */
let RELIEF_DATE = null;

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
      const key = x.c.id + '|' + s;
      out.set(key, { key, card: x.c, s, from, to, absent: abs });
    }
  }
  return [...out.values()].sort((a, b) => a.from - b.from);
}

function reliefCandidates(date, need) {
  const st = S(), rec = st.relief[date], d = reliefDay(date);
  const month = date.slice(0, 7);
  const { cards, list } = placedList(st);
  const busy = {}, teachDay = {};
  const addBusy = (t, sp) => (busy[t] = busy[t] || []).push(sp);
  for (const x of list) {
    if (x.p.d !== d) continue;
    for (const t of x.c.teacherIds) {
      teachDay[t] = (teachDay[t] || 0) + x.p.len;
      addBusy(t, cardSpan(st, x.c, x.p.s));
    }
  }
  const monthCount = {}, dayRelief = {};
  for (const [dt, r] of Object.entries(st.relief)) {
    for (const [key, tid] of Object.entries(r.assign || {})) {
      if (!tid) continue;
      if (dt.slice(0, 7) === month) monthCount[tid] = (monthCount[tid] || 0) + 1;
      if (dt === date && key !== need.key) {
        dayRelief[tid] = (dayRelief[tid] || 0) + 1;
        const [cid, s] = key.split('|'), c = cards.get(cid);
        if (c) addBusy(tid, needSpan(st, c, Number(s)));
      }
    }
  }
  const max = st.reliefSettings.maxPerDay || 2;
  const unav = t => (t.unavailable || []).some(k => {
    const [ud, us] = k.split('-').map(Number), x = st.slots[us];
    return ud === d && x && overlap(need.from, need.to, toMin(x.start), toMin(x.end));
  });
  return st.teachers.filter(t => !absentAt(rec, t.id, need.from, need.to) && (dayRelief[t.id] || 0) < max
    && !(busy[t.id] || []).some(b => b && overlap(need.from, need.to, b[0], b[1])) && !unav(t))
    .map(t => {
      const knows = st.lessons.some(l => l.teacherIds.includes(t.id) && l.classIds.some(c => need.card.classIds.includes(c)));
      const same = t.subjects.includes(need.card.subjectId);
      const score = (monthCount[t.id] || 0) * 3 + (teachDay[t.id] || 0) + (dayRelief[t.id] || 0) * 4 - (knows ? 3 : 0) - (same ? 2 : 0);
      return { t, score, month: monthCount[t.id] || 0, teach: teachDay[t.id] || 0, knows, same };
    }).sort((a, b) => a.score - b.score);
}

function reliefText(date) {
  const st = S(), rec = st.relief[date];
  const lines = [`*JADUAL GURU GANTI (RELIEF)*`, dateLabel(date), ''];
  lines.push('Guru tidak hadir: ' + rec.absents.map(a => `${teacher(a.tid)?.short}${a.reason ? ' (' + a.reason + ')' : ''}`).join(', '), '');
  reliefNeeds(date).forEach((n, i) => {
    const tid = rec.assign[n.key];
    lines.push(`${i + 1}) ${needLabel(n)} | ${classNames(n.card.classIds)} | ${subj(n.card.subjectId)?.code} | Ganti: *${tid ? teacher(tid)?.short : 'BELUM'}* (asal: ${n.absent.map(t => teacher(t)?.short).join(', ')})`);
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
    const needs = reliefNeeds(date);
    body = `<h2>Guru tidak hadir</h2><table class="t"><tr><th>Guru</th><th>Sebab</th><th>Waktu</th><th></th></tr>
      ${rec.absents.map((a, i) => `<tr><td>${esc(teacher(a.tid)?.short)}</td>
        <td><input type="text" value="${esc(a.reason)}" data-chg="relReason" data-i="${i}"></td>
        <td><input type="text" value="${a.slots ? a.slots.map(s => s + 1).join(',') : ''}" placeholder="sepanjang hari" data-chg="relSlots" data-i="${i}" title="Contoh: 1,2,3"></td>
        <td><button class="btn sm bad" data-act="relDel" data-i="${i}">Buang</button></td></tr>`).join('')}</table>
      <h2>Agihan guru ganti (${needs.filter(n => rec.assign[n.key]).length}/${needs.length})</h2>
      <div class="row"><button class="btn go" data-act="relAuto">Agih automatik</button><button class="btn" data-act="relClear">Kosongkan agihan</button>
        <button class="btn" data-act="relWA">Salin teks WhatsApp</button><button class="btn" data-act="relPrint">Cetak slip</button></div>
      <table class="t" style="margin-top:8px"><tr><th>Waktu</th><th>Kelas</th><th>Subjek</th><th>Guru asal</th><th>Guru ganti</th></tr>
      ${needs.map(n => {
        const cands = reliefCandidates(date, n);
        const cur = rec.assign[n.key];
        const opts = cands.map(c => `<option value="${c.t.id}" ${c.t.id === cur ? 'selected' : ''}>${esc(c.t.short)} · relief bulan ini ${c.month} · ajar ${c.teach}${c.knows ? ' · kenal kelas' : ''}${c.same ? ' · opsyen sama' : ''}</option>`).join('');
        const extra = cur && !cands.some(c => c.t.id === cur) ? `<option value="${cur}" selected>${esc(teacher(cur)?.short)} (bertindih!)</option>` : '';
        return `<tr><td>${needLabel(n)}</td><td>${esc(classNames(n.card.classIds))}</td><td>${esc(subj(n.card.subjectId)?.code)}</td>
          <td>${esc(n.absent.map(t => teacher(t)?.short).join(', '))}</td>
          <td><select data-chg="relAssign" data-k="${n.key}"><option value="">– pilih –</option>${extra}${opts}</select></td></tr>`;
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
  });
};
CHG.relReason = el => Store.commit(() => { reliefRec(RELIEF_DATE).absents[el.dataset.i].reason = el.value; });
CHG.relSlots = el => Store.commit(() => {
  const v = el.value.split(/[,\s]+/).map(Number).filter(n => n > 0).map(n => n - 1);
  reliefRec(RELIEF_DATE).absents[el.dataset.i].slots = v.length ? v : null;
});
ACTS.relDel = el => Store.commit(() => { reliefRec(RELIEF_DATE).absents.splice(Number(el.dataset.i), 1); pruneAssign(); });
CHG.relAssign = el => Store.commit(() => { const r = reliefRec(RELIEF_DATE); if (el.value) r.assign[el.dataset.k] = el.value; else delete r.assign[el.dataset.k]; });
CHG.relNote = el => Store.commit(() => { reliefRec(RELIEF_DATE).note = el.value; });
function pruneAssign() {
  const rec = reliefRec(RELIEF_DATE), keys = new Set(reliefNeeds(RELIEF_DATE).map(n => n.key));
  for (const k of Object.keys(rec.assign)) if (!keys.has(k)) delete rec.assign[k];
}
ACTS.relAuto = () => {
  let n = 0;
  Store.commit(() => {
    const rec = reliefRec(RELIEF_DATE);
    pruneAssign();
    for (const need of reliefNeeds(RELIEF_DATE)) {
      if (rec.assign[need.key]) continue;
      const c = reliefCandidates(RELIEF_DATE, need)[0];
      if (c) { rec.assign[need.key] = c.t.id; n++; }
    }
  });
  toast(n + ' waktu diagihkan', 'ok');
};
ACTS.relClear = () => Store.commit(() => { reliefRec(RELIEF_DATE).assign = {}; });
ACTS.relWA = () => {
  const txt = reliefText(RELIEF_DATE);
  navigator.clipboard.writeText(txt).then(() => toast('Teks disalin. Tampal dalam WhatsApp / Telegram.', 'ok'))
    .catch(() => openModal('Teks relief', `<textarea style="width:100%;height:300px">${esc(txt)}</textarea>`));
};
ACTS.relPrint = () => {
  const st = S(), rec = reliefRec(RELIEF_DATE);
  const rows = reliefNeeds(RELIEF_DATE).map(n => `<tr><td>${needLabel(n)}</td><td>${esc(classNames(n.card.classIds))}</td><td>${esc(subj(n.card.subjectId)?.code)}</td>
    <td>${esc(n.absent.map(t => teacher(t)?.short).join(', '))}</td><td><b>${esc(teacher(rec.assign[n.key])?.name || '')}</b></td><td style="width:90px"></td></tr>`).join('');
  printPages(`<div class="page"><h2>Jadual Guru Ganti (Relief)</h2><div>${esc(st.school.name)} · ${dateLabel(RELIEF_DATE)}</div>
    <p>Guru tidak hadir: ${rec.absents.map(a => esc(teacher(a.tid)?.name) + (a.reason ? ' (' + esc(a.reason) + ')' : '')).join('; ')}</p>
    <table class="t"><tr><th>Masa</th><th>Kelas</th><th>Subjek</th><th>Guru asal</th><th>Guru ganti</th><th>Tandatangan</th></tr>${rows}</table>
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
