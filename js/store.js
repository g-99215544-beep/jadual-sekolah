'use strict';
/* Model data, data JADUAL B 2027, Store (localStorage) */
const STORE_KEY = 'jadualSK.v1';
const SEED_VERSION = 21; // naikkan bila data asal (buildSeedState) berubah

function uid(p) { return (p || 'id') + '_' + Math.random().toString(36).slice(2, 9); }

function hhmm(t) { return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }
function makeSlots(start, count, mins) {
  const [h, m] = start.split(':').map(Number);
  let t = h * 60 + m;
  const out = [];
  for (let i = 0; i < count; i++) { out.push({ start: hhmm(t), end: hhmm(t + mins) }); t += mins; }
  return out;
}
function toMin(t) { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; }
// Slot daripada senarai masa ['07:40','08:10',...] (setiap pasangan berturut = satu slot)
function slotsFromTimes(times) { const out = []; for (let i = 0; i + 1 < times.length; i++) out.push({ start: times[i], end: times[i + 1] }); return out; }

const DAY_PRESETS = {
  isnin: [['Isnin', 1], ['Selasa', 2], ['Rabu', 3], ['Khamis', 4], ['Jumaat', 5]],
  ahad: [['Ahad', 0], ['Isnin', 1], ['Selasa', 2], ['Rabu', 3], ['Khamis', 4]],
};

// [id, kod, nama, warna]
const SUBJECTS_2027 = [
  ['BM', 'BM', 'Bahasa Melayu', '#fca5a5'],
  ['BI', 'BI', 'Bahasa Inggeris', '#93c5fd'],
  ['MT', 'MT', 'Matematik', '#fcd34d'],
  ['SN', 'SN/AM', 'Sains / Alam & Manusia', '#86efac'],
  ['PI', 'PI/PM', 'Pendidikan Islam / Pendidikan Moral', '#c4b5fd'],
  ['PJ', 'PJ', 'Pendidikan Jasmani', '#5eead4'],
  ['PK', 'PK', 'Pendidikan Kesihatan', '#99f6e4'],
  ['PSV', 'PSV', 'Pendidikan Seni Visual', '#f9a8d4'],
  ['MZ', 'MZ', 'Pendidikan Muzik', '#f0abfc'],
  ['BAH', 'BA/BC', 'Bahasa Arab / Bahasa Cina', '#d8b4fe'],
  ['TS', 'TASMIK', 'Tasmik', '#a5b4fc'],
  ['SEJ', 'SEJ', 'Sejarah', '#fdba74'],
  ['RBT', 'RBT', 'Reka Bentuk & Teknologi', '#d6d3d1'],
  ['KAR', 'KAR', 'Pembentukan Karakter (15 min)', '#bef264'],
  ['PH', 'PH', 'Perhimpunan', '#e5e7eb'],
  ['MS', '1M1S', '1 Murid 1 Sukan', '#a7f3d0'],
  ['KOKO', 'KOKO', 'Kokurikulum', '#fde68a'],
  ['YS', 'YASIN', 'Bacaan Yasin', '#e9d5ff'],
  ['PRA', 'PI PRA', 'Pendidikan Islam Prasekolah', '#c4b5fd'],
  ['PPKI', 'PI PPKI', 'Pendidikan Islam PPKI', '#c4b5fd'],
];

// Peraturan subjek: days = indeks hari dibenarkan (0 = Isnin), endBy = mesti tamat sebelum/pada masa ini, last = mesti waktu akhir hari itu
const SUBJECT_RULES_2027 = {
  // PJ Selasa-Jumaat (pengguna 10 Dis). Cg Chin 16 Dis: waktu 1-3 (7:40-9:10), terpaksa baru waktu ke-4; maksimum 7 kelas serentak (had padang)
  PJ: { days: [1, 2, 3, 4], endBy: '09:40', maxPeriod: { g1: 3, g23: 4, g46: 4 }, maxAt: 7 }, // Cg Chin 16 Dis: T1 waktu 1-3 sahaja, T2-6 hingga waktu ke-4 (tidak kira rehat/KAR)
  TS: { last: true }, // Tasmik waktu akhir supaya murid Moral boleh balik awal; guru Tasmik tidak boleh bertindih (Cg Chin 16 Dis)
};

// Helaian "38 minggu" (Simulasi JW SK 2027.xlsx): [min jam setahun, waktu manual]
const CURRICULUM_2027 = {
  g1: { BM: [null, 10], BI: [160, 8], MT: [96, 7], SN: [48, 4], PI: [96, 6], PJ: [32, 3], PK: [16, 0], PSV: [null, 0], MZ: [null, 0], BAH: [48, 3], TS: [32, 2], SEJ: [null, 0], RBT: [null, 0], KAR: [null, 5], PH: [16, 1], MS: [null, 2], KOKO: [null, 0], YS: [null, 0] },
  g23: { BM: [192, null], BI: [160, 9], MT: [96, null], SN: [48, null], PI: [96, null], PJ: [32, null], PK: [16, null], PSV: [null, 2], MZ: [null, 1], BAH: [48, null], TS: [32, null], SEJ: [null, 0], RBT: [null, 0], KAR: [null, 0], PH: [16, null], MS: [null, 2], KOKO: [null, 0], YS: [null, 0] },
  g46: { BM: [160, null], BI: [160, 9], MT: [96, null], SN: [64, null], PI: [96, null], PJ: [32, null], PK: [16, null], PSV: [null, 2], MZ: [null, 1], BAH: [48, null], TS: [32, null], SEJ: [32, null], RBT: [32, null], KAR: [null, 0], PH: [16, null], MS: [null, 2], KOKO: [null, 2], YS: [null, 0] },
  // Cg Chin 15 Dis: PdP 49/47/50 termasuk Perhimpunan; Tahun 1 tiada PK/PSV/MZ; BI T2-6 = 9; Yasin tiada slot sendiri (YS 0). MS & KOKO di luar PdP
};

// JADUAL B: [singkatan, nama penuh, opsyen]
const TEACHERS_2027 = [
  ['MAHATHIR', 'MAHATHIR BIN MD. SAHAK', 'PI'],
  ['MUHAIZAM', 'MUHAIZAM BIN MD MOKHTAR', 'PI'],
  ['SHARIMAH', 'SHARIMAH BINTI MD ZIN', 'MT'],
  ['SANGARA', 'SANGARA NANDA A/L KARRUPPIAH', 'PI RBT'],
  ['ZURAINIE', 'NUR ZURAINIE BINTI MOHD FAUZI', 'BM'],
  ['NORLIZAM', 'NORLIZAM BIN IDROSE', 'BM'],
  ['IZZANY', 'NUR IZZANY BINTI MOHD', 'BM MT PSV'],
  ['AFFIQ', 'AFFIQ NAQIUDDIN BIN ALIAS', 'BM PJ PK'],
  ['ELYIA', 'NUR ELYIA BT. MOHD. ZIN', 'BM SEJ'],
  ['UMMI', 'UMMI SYAZA NABILAH BINTI MOHAMAD SUHAIMI', 'BM'],
  ['SOLEH', 'MOHAMAD SOLEHULHAFIZ B. MOHD. SUHAIMI', 'BM SEJ PJ PK'],
  ['AISHAH', 'SITI AISHAH BINTI SULAIMAN', 'BM PJ PK'],
  ['RENUKHA', 'RENUKHA A/P NALLASAMY', 'BI'],
  ['THANA', 'THANALETCHIMI A/P R. RAMA', 'BI'],
  ['SYAFIQAH', 'NUR SYAFIQAH BINTI NIZAMDIN', 'BI'],
  ['WAN', 'WAN AHMAD BIN WAN IBRAHIM', 'BI PJ PK SEJ'],
  ['ZUHAIRA', 'NUR ZUHAIRA BINTI MOHAMED SALIB', 'BI PSV'],
  ['FATIN', 'FATIN NUR SYASYA', 'BI PSV'],
  ['PAMELA', 'PAMELA KHOO BEE LAY', 'BI PI PSV'],
  ['HAZIERAH', 'NUR HAZIERAH BINTI AZMI', 'MT'],
  ['SUFIAN', 'MUHAMMAD SUFIAN BIN MUSTAFA BAKRI', 'MT PJ PK'],
  ['MAGA', 'MAGALETCHUMI A/P VEERAPPEN', 'MT PI'],
  ['VINEETA', 'VINEETA A/P SINGARAVELOO', 'MT PSV'],
  ['CHIN', 'CHIN YAN NING', 'SN'],
  ['PUNITHA', 'PUNITHA A/P MUNUSAMY', 'SN'],
  ['HAADI', 'ABDUL HAADI BIN M ROSLAN', 'SN PJ PK'],
  ['YASIN', 'MUHAMMAD YASIN BIN ABDUL AZIZ', 'SN MZ PJ PK'],
  ['IHSAN', 'MUHAMMAD IHSAN B. SHAIK ALI', 'SN RBT PSV'],
  ['RADHIAH', 'RADHIAH BINTI ZAINON', 'PI TS BAH'],
  ['AFIEYFAH', 'AFIEYFAH BINTI MOHD ALIM', 'PI TS BAH'],
  ['AINA', 'AINA AMIRAH BINTI HALIM', 'PI TS BAH'],
  ['NABIL', "MUHAMMAD NABIL 'ALI BIN MOHD FAKHREY", 'PI TS BAH'],
  ['NURFATIN', 'NURFATIN AFIQAH BINTI HAMZAH', 'PI TS BAH'],
  ['IZZATI', 'NUR IZZATI BINTI SAMSUDIN', 'PI TS BAH'],
  ['AMMAR', 'MUHAMMAD AMMAR BIN MUSTAFFA', 'PI TS BAH'],
  ['HIDAYAH', 'NUR HIDAYAH BINTI ABDUL JALIL', 'PI TS BAH'],
  ['NG', 'NG SHI HUI', 'BAH MZ PSV'],
];

// PEMETAAN GURU SUBJEK 2027 - JADUAL B: kelas|BM|BI|MT|SN(+ = berpasukan)|MZ|PJ&PK|PSV|SEJ|RBT
// 15 Dis: ikut fail Cg Chin (KEMASKINI 14.12.2026). 17 Dis: Cg Chin setuju PJ 1G = AFFIQ, 4G = HAADI (supaya HAADI sempat PJ sebelum 9:40 walaupun jaga KAR)
const MAP_2027 = `
1B|IZZANY|ZUHAIRA|VINEETA|CHIN+YASIN||HAADI|||
1C|ZURAINIE|ZUHAIRA|VINEETA|CHIN+HAADI||WAN|||
1G|AISHAH|WAN|VINEETA|YASIN+HAADI||AFFIQ|||
2B|AISHAH|FATIN|IZZANY|HAADI|NG|AISHAH|VINEETA||
2C|SOLEH|FATIN|MAGA|HAADI|YASIN|AISHAH|PAMELA||
2G|AFFIQ|PAMELA|MAGA|CHIN|YASIN|YASIN|FATIN||
3B|UMMI|THANA|VINEETA|YASIN|NG|SOLEH|FATIN||
3C|ELYIA|PAMELA|SHARIMAH|YASIN|YASIN|HAADI|PAMELA||
3G|AFFIQ|ZUHAIRA|SHARIMAH|YASIN|YASIN|HAADI|FATIN||
4B|ELYIA|RENUKHA|HAZIERAH|IHSAN|YASIN|SOLEH|FATIN|SOLEH|SANGARA
4C|IZZANY|SYAFIQAH|SUFIAN|CHIN|NG|WAN|IZZANY|SOLEH|SANGARA
4G|ZURAINIE|WAN|HAZIERAH|IHSAN|YASIN|HAADI|NG|WAN|SANGARA
5B|NORLIZAM|RENUKHA|HAZIERAH|IHSAN|YASIN|AFFIQ|FATIN|ELYIA|IHSAN
5C|UMMI|SYAFIQAH|MAGA|CHIN|NG|WAN|ZUHAIRA|ELYIA|IHSAN
5G|UMMI|THANA|MAGA|PUNITHA|NG|SUFIAN|IHSAN|ELYIA|IHSAN
6B|NORLIZAM|THANA|HAZIERAH|CHIN|NG|SUFIAN|ZUHAIRA|ELYIA|IHSAN
6C|NORLIZAM|SYAFIQAH|SUFIAN|CHIN|YASIN|HAADI|IHSAN|SOLEH|IHSAN
6G|ZURAINIE|RENUKHA|HAZIERAH|PUNITHA|YASIN|SOLEH|NG|SOLEH|IHSAN`;

// Fail Ustazah Radhiah (JADUAL 2027.pdf, JADUAL BAHASA ARAB DAN TASMIK 2027.pdf, 11 Dis):
// kelas | Al-Quran (3 waktu, '+' = 2 guru) | Ulum (2) | Jawi (1) | Tasmik (2) | Bahasa Arab (3, kelas G tiada)
const PAI_2027 = `
1B|AFIEYFAH+AINA|AFIEYFAH|AFIEYFAH|NURFATIN+HIDAYAH|NURFATIN
1C|NABIL+AMMAR|NABIL|NABIL|AINA|HIDAYAH
1G|RADHIAH+IZZATI|RADHIAH|RADHIAH|RADHIAH|
2B|NURFATIN|NURFATIN|NURFATIN|RADHIAH|NURFATIN
2C|AMMAR+RADHIAH|AMMAR|AMMAR|AMMAR+AFIEYFAH|HIDAYAH
2G|IZZATI+AINA|IZZATI|IZZATI|IZZATI|
3B|AFIEYFAH+AMMAR|AFIEYFAH|AFIEYFAH|AFIEYFAH|HIDAYAH
3C|AINA+IZZATI|AINA|AINA|AINA|NURFATIN
3G|RADHIAH|RADHIAH|RADHIAH|RADHIAH|
4B|AINA+RADHIAH|AINA|AINA|NABIL+AFIEYFAH|NABIL
4C|AMMAR|AMMAR|AMMAR|AMMAR|HIDAYAH
4G|IZZATI+AFIEYFAH|IZZATI|IZZATI|IZZATI|
5B|HIDAYAH|HIDAYAH|HIDAYAH|HIDAYAH|HIDAYAH
5C|AINA+IZZATI|AINA|AINA|AINA|NABIL
5G|NURFATIN+AFIEYFAH|NURFATIN|NURFATIN|NURFATIN|
6B|AFIEYFAH|AFIEYFAH|AFIEYFAH|HIDAYAH|HIDAYAH
6C|NABIL+IZZATI|NABIL|NABIL|NABIL+IZZATI|NABIL
6G|AMMAR|AMMAR|AMMAR|AMMAR|`;
// Tasmik 16 Dis (cadangan kepada Cg Chin, tiada guru bertindih): 4B Nabil+Afieyfah, 3C Aina, 6B Hidayah
// Cg Chin 29 Dis (semakan Cg Muhaizam): Nurfatin Tasmik 1B & 5G sahaja, dikeluarkan daripada Tasmik Tahun 3 (29 waktu)
// Hari Tasmik ikut tahun (0 = Isnin): T1 & T4 Isnin, T2 & T5 Selasa, T3 & T6 Khamis
const TASMIK_DAY_2027 = { 1: 0, 4: 0, 2: 1, 5: 1, 3: 3, 6: 3 }; // Cg Chin 16 Dis: Isnin T1&4, Selasa T2&5, Khamis T3&6

// Guru Pendidikan Moral (kumpulan gabung 3 kelas) mengikut tahun
const PM_2027 = { 1: 'MAGA', 2: 'MUHAIZAM', 3: 'MUHAIZAM', 4: 'PAMELA', 5: 'MAHATHIR', 6: 'SANGARA' };

// Cg Chin 29 Dis (permintaan Cg Muhaizam): PI prasekolah & PPKI, masa tetap. Tiada kelas dalam sistem, jadi pelajaran tanpa kelas yang dikunci pada guru.
// [guru, subjek, [[hari (0 = Isnin), slot mula (0 = 7:40), bil. waktu], ...]] - blok panjang dahulu (ikut susunan lessonBlocks)
const PI_LUAR_2027 = [
  ['RADHIAH', 'PRA', [[0, 1, 2], [2, 2, 2]]], // Isnin 8:10-9:10, Rabu 8:40-9:40
  ['NURFATIN', 'PRA', [[2, 2, 2], [4, 0, 2]]], // Rabu 8:40-9:40, Jumaat 7:40-8:40
  ['NABIL', 'PPKI', [[1, 0, 2], [2, 2, 2], [4, 1, 1]]], // Selasa 7:40-8:40, Rabu 8:40-9:40, Jumaat 8:10-8:40
];

function defaultState() {
  const curriculum = {};
  for (const [g, subs] of Object.entries(CURRICULUM_2027)) {
    curriculum[g] = {};
    for (const [s, [min, override]] of Object.entries(subs)) curriculum[g][s] = { min, override };
  }
  return {
    version: 1,
    school: { name: 'Sekolah Kebangsaan (tukar di Tetapan)', year: 2027, weeks: 38 },
    days: DAY_PRESETS.isnin.map(([name, dow]) => ({ name, dow })),
    // Masa rujukan (untuk waktu guru tidak boleh mengajar)
    slots: makeSlots('07:40', 13, 30),
    // Ikut "SIMULASI JADUAL WAKTU" helaian 38 minggu. Setiap kumpulan ada slot masa sendiri.
    // Jumlah slot = PdP 49/47/50 + 1M1S 2 (+ Koko 2 untuk T4-6), ikut masa balik Cg Chin (14 Dis)
    groups: [
      // Tahun 1: BI 8, tiada PK (Cg Chin)
      { id: 'g1', name: 'Tahun 1 (KP2027)', rehat: [4], periods: [11, 11, 10, 11, 8], // Cg Chin 14 Dis: balik Isn/Sel/Kha 1:20, Rab 12:50, Jum 11:50; Karakter 9.10-9.25, rehat 9.25-9.50
        slots: slotsFromTimes(['07:40', '08:10', '08:40', '09:10', '09:25', '09:50', '10:20', '10:50', '11:20', '11:50', '12:20', '12:50', '13:20', '13:50']) },
      // Rehat dipecah supaya kantin tidak sesak (pengguna): T2-3 9:40-10:10, T4-6 10:40-11:10
      { id: 'g23', name: 'Tahun 2 & 3', rehat: [4], periods: [11, 10, 10, 10, 8], slots: makeSlots('07:40', 13, 30) }, // Cg Chin 14 Dis: balik Isn 1:40, Sel-Kha 1:10, Jum 12:10
      { id: 'g46', name: 'Tahun 4 – 6', rehat: [6], periods: [12, 12, 12, 10, 8], slots: makeSlots('07:40', 13, 30) }, // Cg Chin 14 Dis: balik Isn-Rab 2:10, Kha 1:10, Jum 12:10; Koko Rabu 13:10-14:10
    ],
    subjects: SUBJECTS_2027.map(([id, code, name, color]) => ({ id, code, name, color, ...SUBJECT_RULES_2027[id] })),
    curriculum,
    teachers: [],
    classes: [],
    lessons: [],
    placements: {},
    relief: {},
    reliefSettings: { maxPerDay: 2 },
    // Cg Chin 19 Dis (beg berat): bilangan subjek sehari sekelas, Tahap 1 maks 6, Tahap 2 maks 7; aktiviti tanpa buku tidak dikira
    subjDay: { max: { g1: 6, g23: 6, g46: 7 }, skip: ['KAR', 'PH', 'MS', 'KOKO', 'YS', 'TS'] },
    // Cg Chin 23 Dis: guru mesti sempat rehat (jeda >= restMin minit selepas paling lama maxConsecutive waktu, KAR dikira) dan ada kelas
    // setiap hari kecuali GB, 3 PK, Cg Sufian dan Cg Punitha
    teachRules: { restMin: 30, dailyExcept: ['MAHATHIR', 'MUHAIZAM', 'SHARIMAH', 'SANGARA', 'SUFIAN', 'PUNITHA'].map(s => 't_' + s), maxConsecutive: 5, maxPerDay: 8, onePerDay: true }, // onePerDay: setiap subjek paling banyak sekali (satu blok) sehari bagi setiap kelas // guru tidak boleh mengajar 6 waktu berturut-turut (keputusan pengguna 10 Dis)
  };
}

/* Waktu seminggu: manual jika ada, jika tidak ROUNDUP(min/minggu x 2) */
function calcPeriods(st, groupId, subjectId) {
  const c = (st.curriculum[groupId] || {})[subjectId];
  if (!c) return 0;
  if (c.override !== null && c.override !== undefined && c.override !== '') return Number(c.override);
  if (!c.min) return 0;
  return Math.ceil(c.min / st.school.weeks * 2 - 1e-9);
}

function buildSeedState() {
  const st = defaultState();
  st.seedVersion = SEED_VERSION;
  st.teachers = TEACHERS_2027.map(([short, name, subs]) => ({
    id: 't_' + short, name, short, phone: '', subjects: subs.split(' '), unavailable: [], maxPerDay: null,
  }));
  const T = s => 't_' + s;
  const groupOf = y => (y === 1 ? 'g1' : y <= 3 ? 'g23' : 'g46');
  const addLesson = (subjectId, classIds, teacherIds, extra) => {
    const g = groupOf(Number(classIds[0][1]));
    const perWeek = calcPeriods(st, g, subjectId);
    if (perWeek <= 0) return null;
    const l = { id: uid('l'), subjectId, classIds, teacherIds, perWeek, doubles: 0, maxPerDay: null, ...extra };
    st.lessons.push(l);
    return l;
  };
  const cols = ['BM', 'BI', 'MT', 'SN', 'MZ', 'PJ', 'PSV', 'SEJ', 'RBT'];
  for (const line of MAP_2027.trim().split('\n')) {
    const [name, ...cells] = line.split('|');
    const y = Number(name[0]);
    const cid = 'c' + name;
    st.classes.push({ id: cid, name, groupId: groupOf(y), classTeacher: null });
    cols.forEach((sub, i) => {
      const who = (cells[i] || '').trim();
      if (!who) return;
      const tids = who.split('+').map(T);
      // Peraturan Cg Chin: BM, BI, SN gabung 2 waktu sehari (baki 1 waktu hari lain); BM T2-3 (11) satu blok 3
      const pw = calcPeriods(st, groupOf(y), sub);
      // PSV (16 Dis), SEJ, RBT (22 Dis): Cg Chin - mesti 2 waktu bersambung, tidak boleh diasingkan; PJ/PK kekal 1 waktu (pengguna)
      // MT: blok 2 + baki tunggal, boleh bercantum hingga 3 sehari (T2-6: 2+2+2 / 3+2+1 / 3+3 / 2+2+1+1; T1: 2+2+2+1 / 3+2+2 / 3+3+1)
      const blocks = ['BM', 'BI', 'SN', 'MT'].includes(sub) && pw > 1
        ? (pw === 11 ? [3, 2, 2, 2, 2] : sub === 'MT' && pw === 6 ? [2, 2, 1, 1]
          : [...Array(Math.floor(pw / 2)).fill(2), ...(pw % 2 ? [1] : [])]) : undefined;
      addLesson(sub, [cid], tids, ['PSV', 'SEJ', 'RBT'].includes(sub) && pw === 2 ? { blocks: [2] } : blocks && { blocks, splitOk: sub === 'BM' || sub === 'BI', ...(sub === 'MT' && { dayCap: 3 }) }); // BM/BI: baki 1 waktu boleh hari sama (cth selepas rehat)
      if (sub === 'PJ') addLesson('PK', [cid], tids); // guru PJ juga mengajar PK (PJPK)
    });
    if (y === 1) {
      // Pembentukan Karakter 15 min, 9.10-9.25 setiap hari (slot 3 Tahun 1), terus sebelum rehat
      const kar = addLesson('KAR', [cid], [], { maxPerDay: 1 });
      for (let d = 0; d < kar.perWeek; d++) st.placements[kar.id + '#' + d] = { d, s: 3, locked: true, len: 1 };
    }
  }
  const pai = {};
  for (const line of PAI_2027.trim().split('\n')) {
    const [k, aq, ulum, jawi, ts, ba] = line.split('|');
    pai[k] = { aq: aq.split('+'), ulum: [ulum], jawi: [jawi], ts: ts.split('+'), ba: ba ? [ba] : [] };
  }
  const uniq = a => [...new Set(a)].map(T);
  for (let y = 1; y <= 6; y++) {
    const ks = ['B', 'C', 'G'].map(n => y + n), ids = ks.map(k => 'c' + k), pm = T(PM_2027[y]);
    // PI & PM serentak, 3 kelas gabung: blok Al-Quran 3, Ulum 2, Jawi 1 (hari berlainan), guru PAI setiap kelas + guru PM
    const bt = ['aq', 'ulum', 'jawi'].map(f => [pm, ...uniq(ks.flatMap(k => pai[k][f]))]);
    addLesson('PI', ids, [...new Set(bt.flat())], { blocks: [3, 2, 1], blockTeachers: bt, blockLabels: ['Al-Quran', 'Ulum', 'Jawi'] });
    // BA & BC serentak, 3 kelas gabung, blok 2 + 1: guru BA kelas B & C + guru BC
    addLesson('BAH', ids, [...uniq(ks.flatMap(k => pai[k].ba)), T('NG')], { doubles: 1, maxPerDay: 1 });
    // Tasmik 2 waktu bersambung, waktu akhir, hari ikut tahun (murid Moral balik awal)
    addLesson('TS', ids, uniq(ks.flatMap(k => pai[k].ts)), { blocks: [2], days: [TASMIK_DAY_2027[y]] });
  }
  const ph = addLesson('PH', st.classes.map(c => c.id), []);
  st.placements[ph.id + '#0'] = { d: 0, s: 0, locked: true, len: 1 };
  // 1M1S: Rabu waktu 1-2 (7:40-8:40), semua kelas (pengguna betulkan: Rabu, bukan Selasa)
  const ms = addLesson('MS', st.classes.map(c => c.id), [], { doubles: 1 });
  st.placements[ms.id + '#0'] = { d: 2, s: 0, locked: true, len: 2 };
  // Yasin: Jumaat waktu 1, semua kelas
  const ys = addLesson('YS', st.classes.map(c => c.id), []); // kini 0 waktu (Cg Chin): tiada kad
  if (ys) st.placements[ys.id + '#0'] = { d: 4, s: 0, locked: true, len: 1 };
  // Koko: Rabu jam terakhir (13:10-14:10), Tahun 4-6
  const koko = addLesson('KOKO', st.classes.filter(c => c.groupId === 'g46').map(c => c.id), [], { doubles: 1 });
  st.placements[koko.id + '#0'] = { d: 2, s: 11, locked: true, len: 2 };
  for (const [who, subjectId, times] of PI_LUAR_2027) {
    const blocks = times.map(t => t[2]);
    const l = { id: uid('l'), subjectId, classIds: [], teacherIds: [T(who)], perWeek: blocks.reduce((a, b) => a + b, 0), doubles: 0, maxPerDay: null, blocks };
    st.lessons.push(l);
    times.forEach(([d, s, len], k) => { st.placements[l.id + '#' + k] = { d, s, locked: true, len }; });
  }
  return st;
}

function groupSlots(st, groupId) { const g = st.groups.find(x => x.id === groupId); return (g && g.slots) || st.slots; }
function classGroupId(st, cid) { const c = st.classes.find(x => x.id === cid); return c ? c.groupId : null; }
/* Slot PdP kelas pada hari d: slot kumpulan tolak rehat, diambil dari awal sehingga cukup bilangan */
function groupDaySlots(st, groupId, d) {
  const g = st.groups.find(x => x.id === groupId);
  if (!g) return [];
  const sl = groupSlots(st, groupId), out = [];
  for (let s = 0; s < sl.length && out.length < (g.periods[d] || 0); s++) if (!g.rehat.includes(s)) out.push(s);
  return out;
}
/* Masa sebenar kad (minit) ikut slot kumpulan kelas pertama: [mula, tamat] */
function cardSpan(st, card, s) {
  const sl = groupSlots(st, classGroupId(st, card.classIds[0]));
  const a = sl[s], b = sl[s + card.len - 1];
  return a && b ? [toMin(a.start), toMin(b.end)] : null;
}
/* Paparan guru guna slot rujukan st.slots: tukar slot kad <-> slot rujukan ikut masa mula */
function stdSlotOf(st, card, s) {
  const sp = cardSpan(st, card, s);
  return sp ? st.slots.findIndex(x => toMin(x.start) <= sp[0] && sp[0] < toMin(x.end)) : -1;
}
function cardSlotFromStd(st, card, stdS) {
  const x = st.slots[stdS];
  if (!x) return -1;
  return groupSlots(st, classGroupId(st, card.classIds[0])).findIndex(y => toMin(x.start) <= toMin(y.start) && toMin(y.start) < toMin(x.end));
}
function cardTimeLabel(st, card, s) { const sp = cardSpan(st, card, s); return sp ? hhmm(sp[0]) + '-' + hhmm(sp[1]) : ''; }

/* Kad: cardId = lessonId#k, kad berganda dahulu (len 2) */
const onePerDay = st => !st.teachRules || st.teachRules.onePerDay !== false;
/* Panjang setiap kad (blok bersambung) bagi satu pelajaran */
function lessonBlocks(st, l) {
  if (Array.isArray(l.blocks) && l.blocks.reduce((a, b) => a + b, 0) === l.perWeek) return [...l.blocks].sort((a, b) => b - a);
  const dbl = Math.min(l.doubles || 0, Math.floor(l.perWeek / 2));
  return [...Array(dbl).fill(2), ...Array(l.perWeek - 2 * dbl).fill(1)];
}
/* Had waktu sehari bagi satu pelajaran (peraturan 'sekali sehari': waktu pada hari sama mesti bersambung) */
function lessonDayCap(st, l) {
  if (l.dayCap) return l.dayCap; // cth MT: blok 2,2,1,1 boleh bercantum hingga 3 sehari
  if (l.splitOk) return 3; // BM/BI: blok 2 + baki 1 waktu boleh pada hari sama
  if (Array.isArray(l.blocks) && l.blocks.length) return Math.max(...l.blocks); // cth PI 3+2+1: setiap blok hari berlainan
  if (l.doubles) return 2;
  return l.perWeek <= st.days.length ? 1 : 3; // <= 5 waktu: 1 waktu sehari (cth PJ); lebih: blok bersambung hingga 3
}
function lessonCards(st) {
  const cards = [];
  for (const l of st.lessons) {
    lessonBlocks(st, l).forEach((len, k) => {
      // blockTeachers/blockLabels: guru & nama berbeza bagi setiap blok (cth PI: Al-Quran, Ulum, Jawi)
      cards.push({ id: l.id + '#' + k, lessonId: l.id, len, classIds: l.classIds, teacherIds: (l.blockTeachers && l.blockTeachers[k]) || l.teacherIds,
        subjectId: l.subjectId, label: l.blockLabels && l.blockLabels[k] });
    });
  }
  return cards;
}

function cleanPlacements(st) {
  const cards = new Map(lessonCards(st).map(c => [c.id, c]));
  for (const [id, p] of Object.entries(st.placements)) {
    const c = cards.get(id);
    if (!c || p.d >= st.days.length || !cardSpan(st, c, p.s)) delete st.placements[id];
    else p.len = c.len;
  }
}

function migrate(st) {
  const base = defaultState();
  for (const k of Object.keys(base)) if (st[k] === undefined) st[k] = base[k];
  st.teachers.forEach(t => { t.unavailable = t.unavailable || []; t.subjects = t.subjects || []; });
  st.lessons.forEach(l => { l.teacherIds = l.teacherIds || []; l.doubles = l.doubles || 0; });
  st.groups.forEach(g => { if (!g.slots) g.slots = st.slots.map(x => ({ ...x })); });
  return st;
}

const Store = {
  state: null,
  load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      this.state = raw ? migrate(JSON.parse(raw)) : buildSeedState();
      if ((this.state.seedVersion || 1) < SEED_VERSION &&
          confirm('Data asal JADUAL B 2027 telah dikemas kini (Cg Chin 29 Dis: Nurfatin tidak lagi mengajar Tasmik Tahun 3; waktu Pendidikan Islam prasekolah bagi Radhiah dan Nurfatin, PPKI bagi Nabil, dikunci pada masa tetap. Cg Chin 23 Dis: guru ada rehat sekurang-kurangnya 30 minit selepas paling lama 2 jam 30 minit, dan ada kelas setiap hari. Cg Chin 22 Dis: Sejarah dan RBT mesti 2 waktu bersambung. Cg Chin 19 Dis: subjek sehari maksimum 6 bagi Tahap 1 dan 7 bagi Tahap 2. Cg Chin 17 Dis: guru PJ 1G ditukar ke Cg Affiq, 4G ke Cg Haadi; guru KAR sentiasa guru sebelum rehat, maks 3 kali seminggu. Cg Chin 16 Dis: guru maksimum 8 waktu sehari; PSV 2 waktu bersambung; PJ sebelum rehat - Tahun 1 waktu 1-3, Tahun 2-6 hingga waktu ke-4 (9:40), maks 7 kelas serentak; guru KAR maks 3 kali seminggu; Tasmik Isnin T1&4 / Selasa T2&5 / Khamis T3&6 dengan guru Tasmik 4B, 3C, 6B ditukar).\n\nMuat data baharu? Jadual & relief dalam pelayar ini akan diganti. Pilih Cancel untuk kekalkan data anda.')) {
        this.state = buildSeedState();
        this.save();
      } else if ((this.state.seedVersion || 1) < SEED_VERSION) {
        this.state.seedVersion = SEED_VERSION;
        this.save();
      }
    } catch (e) {
      console.error(e);
      this.state = buildSeedState();
    }
    return this.state;
  },
  save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.state)); }
    catch (e) { console.error(e); if (typeof toast === 'function') toast('Gagal simpan: ' + e.message, 'err'); }
  },
  commit(fn) {
    if (fn) fn(this.state);
    cleanPlacements(this.state);
    this.save();
    if (typeof App !== 'undefined') App.render();
  },
  replace(st) { this.state = migrate(st); cleanPlacements(this.state); this.save(); },
};
