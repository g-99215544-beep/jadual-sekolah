'use strict';
/* Halaman data: Utama, Tetapan, Kalkulator, Subjek, Guru, Kelas, Pelajaran, Data */

/* ---------- Utama ---------- */
function dataWarnings() {
  const st = S(), w = [];
  for (const c of st.classes) {
    const tot = groupTotal(c.groupId), have = classLoad(c.id);
    if (have !== tot) w.push(`Kelas ${c.name}: ${have} waktu pelajaran, slot PdP ${tot}.`);
  }
  const noT = st.lessons.filter(l => !l.teacherIds.length && !['PH', 'KAR', 'TS', 'MS', 'KOKO'].includes(l.subjectId));
  if (noT.length) w.push(`${noT.length} pelajaran tiada guru.`);
  const pending = st.lessons.filter(l => ['PI', 'BAH', 'TS'].includes(l.subjectId) && l.teacherIds.length < 2);
  if (pending.length) w.push(`Guru PAI / BA / Tasmik belum diagihkan (menunggu Ustazah Radhiah): ${pending.length} pelajaran gabung.`);
  return w;
}

VIEWS.dash = () => {
  const st = S();
  const cards = lessonCards(st);
  const placed = cards.filter(c => st.placements[c.id]).length;
  const a = auditPlacements(st);
  const w = dataWarnings();
  const today = todayISO();
  const rel = st.relief[today];
  return `<h1>Utama</h1><p class="muted">${esc(st.school.name)} · ${st.school.year} · ${st.school.weeks} minggu PdP</p>
  <div class="stats">
    <div class="stat"><b>${st.teachers.length}</b>Guru</div>
    <div class="stat"><b>${st.classes.length}</b>Kelas</div>
    <div class="stat"><b>${st.lessons.length}</b>Pelajaran</div>
    <div class="stat"><b>${placed}/${cards.length}</b>Kad diletak</div>
    <div class="stat"><b class="${a.clashes.length ? 'err' : 'ok'}">${a.clashes.length}</b>Pertindihan</div>
    <div class="stat"><b>${rel ? rel.absents.length : 0}</b>Guru tidak hadir hari ini</div>
  </div>
  <div class="box"><h2 style="margin-top:0">Semakan data</h2>
    ${w.length ? '<ul>' + w.map(x => `<li class="warn">${esc(x)}</li>`).join('') + '</ul>' : '<p class="ok">Tiada masalah ditemui.</p>'}
  </div>
  <div class="box"><h2 style="margin-top:0">Langkah</h2>
    <ol>
      <li><a href="#settings">Tetapan</a>: nama sekolah, hari, masa, rehat dan bilangan waktu sehari.</li>
      <li><a href="#calc">Kalkulator</a>: semak waktu seminggu setiap subjek (38 minggu).</li>
      <li><a href="#teachers">Guru</a> dan <a href="#lessons">Pelajaran</a>: semak agihan guru (JADUAL B).</li>
      <li><a href="#tt">Jadual</a>: tekan <b>Jana Automatik</b>, kemudian betulkan dengan seret &amp; lepas.</li>
      <li><a href="#print">Cetak</a> jadual, dan guna <a href="#relief">Relief</a> setiap hari.</li>
    </ol>
  </div>`;
};

/* ---------- Tetapan ---------- */
VIEWS.settings = () => {
  const st = S();
  // Setiap kumpulan ada slot masa sendiri (ikut simulasi Excel)
  const slotTables = st.groups.map(g => `<div class="box"><b>${esc(g.name)}</b>
    <div class="scroll"><table class="t"><tr><th>#</th><th>Mula</th><th>Tamat</th><th>Rehat</th></tr>
    ${groupSlots(st, g.id).map((x, i) => `<tr><td>${i + 1}</td>
      <td><input type="time" value="${x.start}" data-chg="slotTime" data-g="${g.id}" data-i="${i}" data-k="start"></td>
      <td><input type="time" value="${x.end}" data-chg="slotTime" data-g="${g.id}" data-i="${i}" data-k="end"></td>
      <td style="text-align:center"><input type="checkbox" ${g.rehat.includes(i) ? 'checked' : ''} data-chg="rehat" data-g="${g.id}" data-i="${i}"></td></tr>`).join('')}
    </table></div></div>`).join('');
  const groups = st.groups.map(g => `<tr><td><input type="text" value="${esc(g.name)}" data-chg="groupName" data-g="${g.id}"></td>
    ${st.days.map((d, i) => `<td><input type="number" min="0" max="${groupSlots(st, g.id).length}" value="${g.periods[i] || 0}" data-chg="groupPeriods" data-g="${g.id}" data-i="${i}"></td>`).join('')}
    <td class="num"><b>${groupTotal(g.id)}</b></td></tr>`).join('');
  return `<h1>Tetapan</h1>
  <div class="box"><div class="row">
    <label>Nama sekolah <input type="text" size="40" value="${esc(st.school.name)}" data-chg="school" data-k="name"></label>
    <label>Tahun <input type="number" value="${st.school.year}" data-chg="school" data-k="year"></label>
    <label>Minggu PdP <input type="number" value="${st.school.weeks}" data-chg="school" data-k="weeks"></label>
    <label>Hari persekolahan <select data-chg="dayPreset">
      <option value="isnin" ${st.days[0].dow === 1 ? 'selected' : ''}>Isnin – Jumaat</option>
      <option value="ahad" ${st.days[0].dow === 0 ? 'selected' : ''}>Ahad – Khamis</option></select></label>
  </div></div>
  <h2>Bilangan waktu PdP sehari (tidak termasuk rehat)</h2>
  <div class="scroll"><table class="t"><tr><th>Kumpulan</th>${st.days.map(d => `<th>${d.name}</th>`).join('')}<th class="num">Jumlah</th></tr>${groups}</table></div>
  <h2>Masa setiap kumpulan</h2>
  <p class="muted">Slot kelas = slot kumpulan tolak rehat, diambil dari awal sehingga cukup bilangan waktu. Pertembungan guru disemak ikut masa sebenar, jadi kumpulan boleh ada jam berbeza.</p>
  <div class="row box">
    <select id="gen-g">${st.groups.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select>
    <label>Mula <input type="time" id="gen-start" value="07:40"></label>
    <label>Bil. slot <input type="number" id="gen-n" value="13"></label>
    <label>Minit / slot <input type="number" id="gen-m" value="30"></label>
    <button class="btn" data-act="regenSlots">Jana semula slot kumpulan</button>
  </div>
  ${slotTables}
  <h2>Guru</h2>
  <label>Maksimum waktu mengajar berturut-turut <input type="number" min="0" value="${st.teachRules.maxConsecutive}" data-chg="maxRun"></label>
  <span class="muted">0 = tiada had. Waktu bersambung tanpa ruang kosong dikira berturut.</span><br>
  <label class="chk"><input type="checkbox" ${onePerDay(st) ? 'checked' : ''} data-chg="onePerDay"> Setiap subjek sekali sahaja sehari bagi setiap kelas (waktu lebih dijadikan blok bersambung)</label>
  <h2>Relief</h2>
  <label>Had relief seorang guru sehari <input type="number" value="${st.reliefSettings.maxPerDay}" data-chg="reliefMax"></label>`;
};
CHG.school = el => Store.commit(st => { st.school[el.dataset.k] = el.type === 'number' ? Number(el.value) : el.value; });
CHG.dayPreset = el => Store.commit(st => { st.days = DAY_PRESETS[el.value].map(([name, dow]) => ({ name, dow })); });
CHG.slotTime = el => Store.commit(st => { st.groups.find(x => x.id === el.dataset.g).slots[el.dataset.i][el.dataset.k] = el.value; });
CHG.rehat = el => Store.commit(st => {
  const g = st.groups.find(x => x.id === el.dataset.g), i = Number(el.dataset.i);
  g.rehat = el.checked ? [...new Set([...g.rehat, i])].sort((a, b) => a - b) : g.rehat.filter(x => x !== i);
});
CHG.groupName = el => Store.commit(st => { st.groups.find(x => x.id === el.dataset.g).name = el.value; });
CHG.groupPeriods = el => Store.commit(st => { st.groups.find(x => x.id === el.dataset.g).periods[el.dataset.i] = Number(el.value); });
CHG.maxRun = el => Store.commit(st => { st.teachRules.maxConsecutive = Math.max(0, Number(el.value) || 0); });
CHG.onePerDay = el => Store.commit(st => { st.teachRules.onePerDay = el.checked; });
CHG.reliefMax = el => Store.commit(st => { st.reliefSettings.maxPerDay = Number(el.value) || 1; });
ACTS.regenSlots = () => {
  const n = Number($('#gen-n').value), m = Number($('#gen-m').value);
  if (!(n > 0 && m > 0)) return toast('Nilai tidak sah', 'err');
  if (!confirm('Jana semula slot masa kumpulan ini? Penempatan di luar slot baharu akan dibuang.')) return;
  const gid = $('#gen-g').value;
  Store.commit(st => { st.groups.find(x => x.id === gid).slots = makeSlots($('#gen-start').value, n, m); });
};

/* ---------- Kalkulator ---------- */
VIEWS.calc = () => {
  const st = S(), W = st.school.weeks;
  const tables = st.groups.map(g => {
    let tot = 0;
    const rows = st.subjects.map(sb => {
      const c = (st.curriculum[g.id] || {})[sb.id] || { min: null, override: null };
      const B = c.min ? c.min / W : null;
      const Ckira = c.min ? Math.ceil(B * 2 - 1e-9) : null;
      const used = calcPeriods(st, g.id, sb.id);
      const D = used / 2 * W;
      const E = c.min ? D - c.min : null;
      tot += used;
      return `<tr><td>${esc(sb.code)}</td><td>${esc(sb.name)}</td>
        <td><input type="number" value="${c.min ?? ''}" data-chg="curMin" data-g="${g.id}" data-s="${sb.id}"></td>
        <td class="num">${B === null ? '' : B.toFixed(2)}</td><td class="num">${Ckira ?? ''}</td>
        <td><input type="number" value="${c.override ?? ''}" placeholder="auto" data-chg="curOv" data-g="${g.id}" data-s="${sb.id}"></td>
        <td class="num"><b>${used}</b></td><td class="num">${D}</td><td class="num ${E < 0 ? 'err' : ''}">${E === null ? '' : (E > 0 ? '+' : '') + E}</td></tr>`;
    }).join('');
    const slots = groupTotal(g.id);
    return `<h2>${esc(g.name)}</h2><div class="scroll"><table class="t">
      <tr><th>Kod</th><th>Subjek</th><th>A: Min. jam setahun</th><th class="num">B: Jam seminggu (A/${W})</th><th class="num">C: ROUNDUP(B×2)</th><th>Waktu manual</th><th class="num">Waktu dipakai</th><th class="num">D: Jam setahun</th><th class="num">E: Beza (D−A)</th></tr>
      ${rows}<tr><th colspan="6">Jumlah waktu seminggu</th><th class="num ${tot === slots ? 'ok' : 'err'}">${tot}</th><th colspan="2">Slot PdP seminggu: ${slots}</th></tr></table></div>`;
  }).join('');
  return `<h1>Kalkulator Waktu</h1>
  <p class="muted">1 waktu = 30 minit. B = jam minimum setahun ÷ ${W} minggu; C = ROUNDUP(B × 2); D = C ÷ 2 × ${W}; E = D − A. Isi "Waktu manual" untuk mengatasi kiraan (contoh Tahun 1 KP2027).</p>
  <div class="row"><button class="btn pri" data-act="syncLessons">Selaraskan waktu pelajaran dengan kalkulator</button></div>
  ${tables}`;
};
CHG.curMin = el => Store.commit(st => { cur(st, el).min = el.value === '' ? null : Number(el.value); });
CHG.curOv = el => Store.commit(st => { cur(st, el).override = el.value === '' ? null : Number(el.value); });
function cur(st, el) {
  st.curriculum[el.dataset.g] = st.curriculum[el.dataset.g] || {};
  return (st.curriculum[el.dataset.g][el.dataset.s] = st.curriculum[el.dataset.g][el.dataset.s] || { min: null, override: null });
}
function syncLessonsFromCurriculum(st) {
  let n = 0;
  for (const l of st.lessons) {
    if (l.subjectId === 'KAR') continue; // Karakter dipecah 5 pelajaran x 1 (guru berbeza setiap hari)
    const c = st.classes.find(x => x.id === l.classIds[0]);
    if (!c || !st.classes.filter(x => l.classIds.includes(x.id)).every(x => x.groupId === c.groupId)) continue;
    const p = calcPeriods(st, c.groupId, l.subjectId);
    if (p !== l.perWeek) { l.perWeek = p; n++; }
  }
  st.lessons = st.lessons.filter(l => l.perWeek > 0);
  return n;
}
ACTS.syncLessons = () => { let n; Store.commit(st => { n = syncLessonsFromCurriculum(st); }); toast(n + ' pelajaran dikemas kini', 'ok'); };

/* ---------- Subjek ---------- */
VIEWS.subjects = () => `<h1>Subjek</h1>
  <p class="muted">Hari dibenarkan, "Tamat sebelum" & "Waktu akhir" dikunci semasa jana dan pindah kad. Kosongkan untuk tiada had.</p>
  <div class="scroll"><table class="t"><tr><th>Kod</th><th>Nama</th><th>Warna</th><th>Hari dibenarkan</th><th>Tamat sebelum</th><th>Waktu akhir</th><th class="num">Pelajaran</th><th></th></tr>
  ${S().subjects.map(s => `<tr><td><input type="text" size="8" value="${esc(s.code)}" data-chg="subj" data-id="${s.id}" data-k="code"></td>
    <td><input type="text" size="40" value="${esc(s.name)}" data-chg="subj" data-id="${s.id}" data-k="name"></td>
    <td><input type="color" value="${s.color}" data-chg="subj" data-id="${s.id}" data-k="color"></td>
    <td style="white-space:nowrap">${S().days.map((d, i) => `<label class="chk"><input type="checkbox" ${(s.days || []).includes(i) ? 'checked' : ''} data-chg="subjDay" data-id="${s.id}" data-i="${i}">${esc(d.name.slice(0, 3))}</label>`).join(' ')}</td>
    <td><input type="time" value="${s.endBy || ''}" data-chg="subj" data-id="${s.id}" data-k="endBy"></td>
    <td style="text-align:center"><input type="checkbox" ${s.last ? 'checked' : ''} data-chg="subjLast" data-id="${s.id}"></td>
    <td class="num">${S().lessons.filter(l => l.subjectId === s.id).length}</td>
    <td><button class="btn sm bad" data-act="delSubj" data-id="${s.id}">Padam</button></td></tr>`).join('')}
  </table></div><p><button class="btn pri" data-act="addSubj">+ Tambah subjek</button></p>`;
CHG.subj = el => Store.commit(st => { st.subjects.find(x => x.id === el.dataset.id)[el.dataset.k] = el.value; });
CHG.subjLast = el => Store.commit(st => { st.subjects.find(x => x.id === el.dataset.id).last = el.checked; });
CHG.subjDay = el => Store.commit(st => {
  const s = st.subjects.find(x => x.id === el.dataset.id), i = Number(el.dataset.i);
  const set = new Set(s.days || []);
  el.checked ? set.add(i) : set.delete(i);
  s.days = [...set].sort();
});
ACTS.addSubj = () => Store.commit(st => { st.subjects.push({ id: uid('s'), code: 'BARU', name: 'Subjek baharu', color: '#cbd5e1' }); });
ACTS.delSubj = el => {
  const id = el.dataset.id;
  if (S().lessons.some(l => l.subjectId === id)) return toast('Subjek masih digunakan dalam pelajaran', 'err');
  if (confirm('Padam subjek ini?')) Store.commit(st => { st.subjects = st.subjects.filter(x => x.id !== id); });
};

/* ---------- Guru ---------- */
VIEWS.teachers = () => {
  const st = S();
  const rows = [...st.teachers].sort((a, b) => a.short.localeCompare(b.short)).map(t => {
    const load = teacherLoad(t.id);
    return `<tr><td><a href="#" data-act="editTeacher" data-id="${t.id}"><b>${esc(t.short)}</b></a></td><td>${esc(t.name)}</td>
      <td>${t.subjects.map(s => `<span class="pill">${esc(subj(s)?.code || s)}</span>`).join('')}</td>
      <td class="num">${load}</td><td class="num">${t.unavailable.length || ''}</td><td>${esc(t.phone || '')}</td>
      <td><button class="btn sm" data-act="ttTeacher" data-id="${t.id}">Jadual</button></td></tr>`;
  }).join('');
  return `<h1>Guru</h1><p class="muted">Beban = jumlah waktu seminggu daripada pelajaran (kumpulan gabung dikira penuh).</p>
  <p><button class="btn pri" data-act="editTeacher">+ Tambah guru</button></p>
  <div class="scroll"><table class="t"><tr><th>Singkatan</th><th>Nama</th><th>Opsyen</th><th class="num">Beban</th><th class="num">Slot tak boleh</th><th>Telefon</th><th></th></tr>${rows}</table></div>`;
};
ACTS.ttTeacher = el => { TT.mode = 'teacher'; TT.id = el.dataset.id; App.go('tt'); };
ACTS.editTeacher = (el, ev) => {
  ev.preventDefault();
  const st = S();
  const t = el.dataset.id ? teacher(el.dataset.id) : { id: '', name: '', short: '', phone: '', subjects: [], unavailable: [], maxPerDay: null };
  const un = new Set(t.unavailable);
  const grid = `<table class="unav"><tr><th></th>${st.slots.map((x, i) => `<th title="${x.start}-${x.end}">${x.start}</th>`).join('')}</tr>
    ${st.days.map((d, di) => `<tr><th>${d.name}</th>${st.slots.map((_, si) => `<td class="${un.has(di + '-' + si) ? 'x' : ''}" data-act="toggleUnav" data-k="${di}-${si}"></td>`).join('')}</tr>`).join('')}</table>`;
  openModal(t.id ? 'Guru: ' + t.short : 'Guru baharu', `
    <div class="row"><label>Singkatan <input type="text" id="t-short" value="${esc(t.short)}"></label>
      <label class="grow">Nama penuh <input type="text" id="t-name" style="width:100%" value="${esc(t.name)}"></label></div>
    <div class="row" style="margin-top:8px"><label>Telefon <input type="tel" id="t-phone" value="${esc(t.phone || '')}"></label>
      <label>Had waktu sehari <input type="number" id="t-max" value="${t.maxPerDay ?? ''}" placeholder="tiada"></label></div>
    <p><b>Opsyen</b><br>${st.subjects.map(s => `<label class="chk"><input type="checkbox" class="t-sub" value="${s.id}" ${t.subjects.includes(s.id) ? 'checked' : ''}>${esc(s.code)}</label>`).join('')}</p>
    <p><b>Waktu tidak boleh mengajar</b> <span class="muted">(klik petak)</span></p><div class="scroll" id="t-unav">${grid}</div>`,
    `${t.id ? `<button class="btn bad" data-act="delTeacher" data-id="${t.id}">Padam</button>` : ''}<span class="grow"></span>
     <button class="btn" data-act="closeModal">Batal</button><button class="btn pri" data-act="saveTeacher" data-id="${t.id}">Simpan</button>`);
};
ACTS.toggleUnav = el => el.classList.toggle('x');
ACTS.saveTeacher = el => {
  const short = $('#t-short').value.trim();
  if (!short) return toast('Singkatan diperlukan', 'err');
  const data = {
    short, name: $('#t-name').value.trim() || short, phone: $('#t-phone').value.trim(),
    maxPerDay: $('#t-max').value ? Number($('#t-max').value) : null,
    subjects: $$('.t-sub:checked').map(x => x.value),
    unavailable: $$('#t-unav td.x').map(x => x.dataset.k),
  };
  Store.commit(st => {
    if (el.dataset.id) Object.assign(st.teachers.find(x => x.id === el.dataset.id), data);
    else st.teachers.push({ id: uid('t'), ...data });
  });
  closeModal();
};
ACTS.delTeacher = el => {
  if (!confirm('Padam guru ini? Guru akan dikeluarkan daripada semua pelajaran.')) return;
  Store.commit(st => {
    st.teachers = st.teachers.filter(x => x.id !== el.dataset.id);
    st.lessons.forEach(l => { l.teacherIds = l.teacherIds.filter(x => x !== el.dataset.id); });
  });
  closeModal();
};

/* ---------- Kelas ---------- */
VIEWS.classes = () => {
  const st = S();
  const tOpts = sel => '<option value="">–</option>' + [...st.teachers].sort((a, b) => a.short.localeCompare(b.short)).map(t => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.short)}</option>`).join('');
  return `<h1>Kelas</h1>
  <div class="scroll"><table class="t"><tr><th>Nama</th><th>Kumpulan</th><th>Guru kelas</th><th class="num">Waktu pelajaran</th><th class="num">Slot PdP</th><th></th></tr>
  ${st.classes.map(c => {
    const have = classLoad(c.id), tot = groupTotal(c.groupId);
    return `<tr><td><input type="text" size="8" value="${esc(c.name)}" data-chg="cls" data-id="${c.id}" data-k="name"></td>
    <td><select data-chg="cls" data-id="${c.id}" data-k="groupId">${st.groups.map(g => `<option value="${g.id}" ${g.id === c.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></td>
    <td><select data-chg="cls" data-id="${c.id}" data-k="classTeacher">${tOpts(c.classTeacher)}</select></td>
    <td class="num ${have === tot ? 'ok' : 'err'}">${have}</td><td class="num">${tot}</td>
    <td><button class="btn sm" data-act="ttClass" data-id="${c.id}">Jadual</button> <button class="btn sm bad" data-act="delClass" data-id="${c.id}">Padam</button></td></tr>`;
  }).join('')}</table></div>
  <p><button class="btn pri" data-act="addClass">+ Tambah kelas</button></p>`;
};
CHG.cls = el => Store.commit(st => { st.classes.find(x => x.id === el.dataset.id)[el.dataset.k] = el.value || null; });
ACTS.addClass = () => Store.commit(st => { st.classes.push({ id: uid('c'), name: 'Baru', groupId: st.groups[0].id, classTeacher: null }); });
ACTS.ttClass = el => { TT.mode = 'class'; TT.id = el.dataset.id; App.go('tt'); };
ACTS.delClass = el => {
  if (!confirm('Padam kelas ini? Ia dikeluarkan daripada semua pelajaran.')) return;
  Store.commit(st => {
    st.classes = st.classes.filter(x => x.id !== el.dataset.id);
    st.lessons = st.lessons.filter(l => l.classIds.join() !== el.dataset.id); // pelajaran tanpa kelas (PI pra/PPKI) kekal
    st.lessons.forEach(l => { l.classIds = l.classIds.filter(x => x !== el.dataset.id); });
  });
};

/* ---------- Pelajaran ---------- */
let LESSON_MODE = 'matrix';
VIEWS.lessons = () => {
  const st = S();
  const subs = st.subjects.filter(s => st.lessons.some(l => l.subjectId === s.id && l.classIds.length));
  let body;
  if (LESSON_MODE === 'matrix') {
    body = `<div class="scroll"><table class="t matrix"><tr><th>Kelas</th>${subs.map(s => `<th style="background:${s.color}">${esc(s.code)}</th>`).join('')}<th class="num">Jumlah</th></tr>
    ${st.classes.map(c => {
      const have = classLoad(c.id), tot = groupTotal(c.groupId);
      return `<tr><th>${esc(c.name)}</th>${subs.map(s => {
        const ls = st.lessons.filter(l => l.subjectId === s.id && l.classIds.includes(c.id));
        if (!ls.length) return `<td class="none" data-act="newLesson" data-c="${c.id}" data-s="${s.id}"></td>`;
        return `<td>${ls.map(l => `<div data-act="editLesson" data-id="${l.id}">${esc(teacherShorts(l.teacherIds))} <span class="muted">${l.perWeek}${l.doubles ? ' (' + l.doubles + '×2)' : ''}${l.classIds.length > 1 ? ' ⧉' : ''}</span></div>`).join('')}</td>`;
      }).join('')}<td class="num ${have === tot ? 'ok' : 'err'}">${have}/${tot}</td></tr>`;
    }).join('')}</table></div>
    <p class="muted">⧉ = kelas digabung (serentak). Klik petak untuk ubah; petak kosong untuk tambah.</p>`;
  } else {
    body = `<table class="t"><tr><th>Subjek</th><th>Kelas</th><th>Guru</th><th class="num">Waktu</th><th class="num">Berganda</th><th class="num">Had sehari</th><th></th></tr>
    ${st.lessons.map(l => `<tr><td>${esc(subj(l.subjectId)?.code)}</td><td>${esc(classNames(l.classIds))}</td><td>${esc(teacherShorts(l.teacherIds))}</td>
      <td class="num">${l.perWeek}</td><td class="num">${l.doubles || ''}</td><td class="num">${l.maxPerDay || ''}</td>
      <td><button class="btn sm" data-act="editLesson" data-id="${l.id}">Ubah</button></td></tr>`).join('')}</table>`;
  }
  return `<h1>Pelajaran (Agihan Guru)</h1>
  <div class="row"><button class="btn ${LESSON_MODE === 'matrix' ? 'on' : ''}" data-act="lessonMode" data-m="matrix">Matriks</button>
    <button class="btn ${LESSON_MODE === 'list' ? 'on' : ''}" data-act="lessonMode" data-m="list">Senarai</button>
    <span class="grow"></span><button class="btn pri" data-act="newLesson">+ Tambah pelajaran</button></div>${body}`;
};
ACTS.lessonMode = el => { LESSON_MODE = el.dataset.m; App.render(); };
ACTS.newLesson = el => lessonModal({ id: '', subjectId: el.dataset.s || S().subjects[0].id, classIds: el.dataset.c ? [el.dataset.c] : [], teacherIds: [], perWeek: 1, doubles: 0, maxPerDay: null });
ACTS.editLesson = el => lessonModal(lesson(el.dataset.id));
function lessonModal(l) {
  const st = S();
  const byGroup = st.groups.map(g => `<div><b>${esc(g.name)}:</b> ${st.classes.filter(c => c.groupId === g.id).map(c => `<label class="chk"><input type="checkbox" class="l-cls" value="${c.id}" ${l.classIds.includes(c.id) ? 'checked' : ''}>${esc(c.name)}</label>`).join('')}</div>`).join('');
  const ts = [...st.teachers].sort((a, b) => (b.subjects.includes(l.subjectId) - a.subjects.includes(l.subjectId)) || a.short.localeCompare(b.short));
  openModal(l.id ? 'Ubah pelajaran' : 'Pelajaran baharu', `
    <div class="row"><label>Subjek <select id="l-sub">${st.subjects.map(s => `<option value="${s.id}" ${s.id === l.subjectId ? 'selected' : ''}>${esc(s.code)} – ${esc(s.name)}</option>`).join('')}</select></label></div>
    <div class="row" style="margin-top:8px">
      <label>Waktu seminggu <input type="number" id="l-pw" min="1" value="${l.perWeek}"></label>
      <label>Bil. blok berganda <input type="number" id="l-db" min="0" value="${l.doubles || 0}"></label>
      <label>Had kad sehari <input type="number" id="l-max" min="0" value="${l.maxPerDay ?? ''}" placeholder="auto"></label></div>
    <p><b>Kelas</b> <span class="muted">(pilih lebih daripada satu untuk kelas gabung serentak)</span>${byGroup}</p>
    <p><b>Guru</b> <span class="muted">(opsyen subjek di atas; pilih beberapa guru jika serentak / berpasukan)</span><br>
    ${ts.map(t => `<label class="chk"><input type="checkbox" class="l-t" value="${t.id}" ${l.teacherIds.includes(t.id) ? 'checked' : ''}>${esc(t.short)} <span class="muted">(${teacherLoad(t.id)})</span></label>`).join('')}</p>`,
    `${l.id ? `<button class="btn bad" data-act="delLesson" data-id="${l.id}">Padam</button>` : ''}<span class="grow"></span>
     <button class="btn" data-act="closeModal">Batal</button><button class="btn pri" data-act="saveLesson" data-id="${l.id}">Simpan</button>`);
}
ACTS.saveLesson = el => {
  const data = {
    subjectId: $('#l-sub').value, perWeek: Number($('#l-pw').value), doubles: Number($('#l-db').value) || 0,
    maxPerDay: $('#l-max').value ? Number($('#l-max').value) : null,
    classIds: $$('.l-cls:checked').map(x => x.value), teacherIds: $$('.l-t:checked').map(x => x.value),
  };
  if (!data.classIds.length && lesson(el.dataset.id)?.classIds.length !== 0) return toast('Pilih sekurang-kurangnya satu kelas', 'err');
  if (!(data.perWeek > 0)) return toast('Waktu seminggu mesti lebih daripada 0', 'err');
  if (data.doubles * 2 > data.perWeek) return toast('Blok berganda melebihi waktu seminggu', 'err');
  Store.commit(st => {
    if (el.dataset.id) Object.assign(st.lessons.find(x => x.id === el.dataset.id), data);
    else st.lessons.push({ id: uid('l'), ...data });
  });
  closeModal();
};
ACTS.delLesson = el => {
  if (!confirm('Padam pelajaran ini?')) return;
  Store.commit(st => { st.lessons = st.lessons.filter(x => x.id !== el.dataset.id); });
  closeModal();
};

/* ---------- Data ---------- */
VIEWS.data = () => `<h1>Data</h1>
  <div class="box"><h2 style="margin-top:0">Sandaran</h2>
    <p class="muted">Data disimpan dalam pelayar ini sahaja. Muat turun sandaran secara berkala.</p>
    <div class="row"><button class="btn pri" data-act="backup">Muat turun sandaran (.json)</button>
    <label class="btn">Pulihkan dari fail <input type="file" accept=".json,application/json" data-chg="restore" hidden></label></div></div>
  <div class="box"><h2 style="margin-top:0">Eksport CSV (Excel)</h2>
    <div class="row"><button class="btn" data-act="csvTT">Jadual semua kelas</button><button class="btn" data-act="csvLessons">Agihan guru</button><button class="btn" data-act="csvLoad">Beban guru</button></div></div>
  <div class="box"><h2 style="margin-top:0">Set semula</h2>
    <div class="row"><button class="btn" data-act="resetSeed">Muat semula data JADUAL B 2027</button>
    <button class="btn" data-act="clearTT">Kosongkan jadual sahaja</button>
    <button class="btn bad" data-act="clearAll">Kosongkan semua (guru, kelas, pelajaran)</button></div></div>`;
ACTS.backup = () => download(`jadual-${S().school.year}-${todayISO()}.json`, JSON.stringify(S(), null, 1), 'application/json');
CHG.restore = el => {
  const f = el.files[0];
  if (!f) return;
  f.text().then(txt => {
    const st = JSON.parse(txt);
    if (!st.lessons || !st.teachers || !st.classes) throw new Error('Bukan fail sandaran jadual');
    if (!confirm('Ganti semua data semasa dengan fail ini?')) return;
    Store.replace(st); App.render(); toast('Data dipulihkan', 'ok');
  }).catch(e => toast('Gagal: ' + e.message, 'err'));
};
ACTS.csvTT = () => {
  const st = S(), rows = [['Kelas', 'Hari', 'Waktu', 'Masa', 'Subjek', 'Guru']];
  const cards = new Map(lessonCards(st).map(c => [c.id, c]));
  for (const c of st.classes) for (let d = 0; d < st.days.length; d++) for (let s = 0; s < groupSlots(st, c.groupId).length; s++) {
    const hit = Object.entries(st.placements).find(([id, p]) => p.d === d && s >= p.s && s < p.s + p.len && cards.get(id)?.classIds.includes(c.id));
    if (hit) { const cd = cards.get(hit[0]), x = groupSlots(st, c.groupId)[s]; rows.push([c.name, st.days[d].name, s + 1, x.start + '-' + x.end, subj(cd.subjectId)?.code, teacherShorts(cd.teacherIds)]); }
  }
  download('jadual-kelas.csv', toCSV(rows), 'text/csv;charset=utf-8');
};
ACTS.csvLessons = () => download('agihan-guru.csv', toCSV([['Subjek', 'Kelas', 'Guru', 'Waktu seminggu', 'Berganda'],
  ...S().lessons.map(l => [subj(l.subjectId)?.code, classNames(l.classIds), teacherShorts(l.teacherIds), l.perWeek, l.doubles || 0])]), 'text/csv;charset=utf-8');
ACTS.csvLoad = () => download('beban-guru.csv', toCSV([['Singkatan', 'Nama', 'Beban seminggu'],
  ...S().teachers.map(t => [t.short, t.name, teacherLoad(t.id)])]), 'text/csv;charset=utf-8');
ACTS.resetSeed = () => { if (confirm('Ganti SEMUA data dengan data JADUAL B 2027 asal? Jadual & relief akan hilang.')) { Store.replace(buildSeedState()); App.render(); } };
ACTS.clearTT = () => { if (confirm('Buang semua penempatan kecuali yang berkunci?')) Store.commit(st => { for (const [id, p] of Object.entries(st.placements)) if (!p.locked) delete st.placements[id]; }); };
ACTS.clearAll = () => {
  if (!confirm('Kosongkan semua guru, kelas, pelajaran, jadual dan relief? Tetapan dan kalkulator dikekalkan.')) return;
  Store.commit(st => { st.teachers = []; st.classes = []; st.lessons = []; st.placements = {}; st.relief = {}; });
};
