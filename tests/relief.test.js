// Ujian peraturan relief pada jadual semasa. Jalankan dari folder projek: node tests/relief.test.js
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const files = ['jadual-semasa', 'store', 'solver', 'ui', 'views-timetable', 'views-relief'];
vm.runInThisContext(files.map(f => fs.readFileSync(`${__dirname}/../js/${f}.js`, 'utf8').replace("'use strict';", '')).join('\n')
  + '\nglobalThis.X = { Store, buildSeedState, placedList, reliefNeeds, reliefCandidates, reliefAuto, cardSpan, absTime };');
const st = X.Store.state = X.buildSeedState(), { list } = X.placedList(st);
const dates = ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15'];
const PENTADBIR = ['t_MAHATHIR', 't_MUHAIZAM', 't_SHARIMAH', 't_SANGARA'];
const setup = (d, absents, off) => { st.relief = { [dates[d]]: { absents: absents.map(a => ({ reason: '', slots: null, ...a })), assign: {}, dayIdx: null, off } }; return st.relief[dates[d]]; };

let filled = 0, none = 0, covered = 0, pairs = 0, samePair = 0;
for (let d = 0; d < 5; d++) for (const t of st.teachers) {
  const rec = setup(d, [{ tid: t.id }]), [a, b] = X.reliefAuto(dates[d]), needs = X.reliefNeeds(dates[d]);
  filled += a; none += b;
  const got = {};
  for (const n of needs) {
    if (n.covered.length) { covered++; assert(!n.covered.includes(t.id) && !rec.assign[n.key]); continue; }
    const r = rec.assign[n.key];
    if (r) (got[r] = got[r] || []).push(n);
    const nx = needs.find(m => m.card.id === n.card.id && m.s === n.s + 1);
    if (nx) { pairs++; if (r === rec.assign[nx.key]) samePair++; }
  }
  for (const [r, ns] of Object.entries(got)) { // semakan bebas daripada kod app
    assert(r !== t.id && ns.length <= 2 && !PENTADBIR.includes(r));
    const own = list.filter(x => x.p.d === d && x.c.teacherIds.includes(r));
    const iv = own.map(x => X.cardSpan(st, x.c, x.p.s)).concat(ns.map(n => [n.from, n.to])).sort((x, y) => x[0] - y[0]);
    let s = iv[0][0], e = iv[0][1];
    iv.slice(1).forEach(([f, g]) => { assert(f >= e, 'bertindih'); if (f - e >= 30) s = f; e = g; assert(e - s <= 150, 'tiada rehat ' + r); });
    assert(own.reduce((q, x) => q + (x.c.subjectId === 'KAR' ? 0 : x.p.len), 0) + ns.filter(n => n.card.subjectId !== 'KAR').length <= 8);
  }
}
console.log({ filled, none, covered, pairs, samePair });
assert(none === 0);

// Kurang kelas hari itu didahulukan, walaupun guru itu sudah banyak relief bulan ini; untick = tidak lagi
const lightDay = () => {
  setup(0, [{ tid: 't_IZZANY' }]);
  const n = X.reliefNeeds(dates[0])[0], ok = X.reliefCandidates(dates[0], n).filter(c => !c.bad.length);
  const min = Math.min(...ok.map(c => c.teach)), pick = ok.find(c => c.teach === min);
  assert(ok.some(c => c.teach > min));
  st.relief['2027-01-04'] = { absents: [], assign: Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => ['x|' + i, pick.t.id])) };
  return [n, min];
};
const [nl, min] = lightDay(), top = () => X.reliefCandidates(dates[0], nl).filter(c => !c.bad.length);
assert.equal(top()[0].teach, min);
top().forEach((c, i, a) => assert(!i || a[i - 1].teach <= c.teach));
st.relief[dates[0]].off = { light: true };
assert(top().some((c, i, a) => i && a[i - 1].teach > c.teach));

// Untick: peraturan wajib tidak lagi menghalang
const n0 = (setup(0, [{ tid: 't_IZZANY' }]), X.reliefNeeds(dates[0])[0]);
assert(X.reliefCandidates(dates[0], n0).filter(c => PENTADBIR.includes(c.t.id)).every(c => c.bad.includes('GB/PK')));
setup(0, [{ tid: 't_IZZANY' }], { run: true, day: true, max: true, pent: true });
assert(X.reliefCandidates(dates[0], n0).every(c => !c.bad.length));
// Berpasukan: untick 'co' -> perlu guru ganti
const co = X.placedList(st).list.find(x => x.c.subjectId === 'SN' && x.c.teacherIds.length === 2);
setup(co.p.d, [{ tid: co.c.teacherIds[0] }]); assert(X.reliefNeeds(dates[co.p.d]).find(n => n.card.id === co.c.id).covered.length === 1);
setup(co.p.d, [{ tid: co.c.teacherIds[0] }], { co: true }); assert(X.reliefNeeds(dates[co.p.d]).find(n => n.card.id === co.c.id).covered.length === 0);
// Kelas gabung: dua guru PAI tiada = dua guru ganti
const pi = list.find(x => x.c.subjectId === 'PI' && x.p.len === 1);
setup(pi.p.d, pi.c.teacherIds.slice(0, 2).map(tid => ({ tid }))); assert.equal(X.reliefNeeds(dates[pi.p.d]).filter(n => n.card.id === pi.c.id).length, 2);
// Tiada separuh hari: hanya waktu yang di-tick
setup(1, [{ tid: 't_ZUHAIRA', slots: [1, 2] }]); const part = X.reliefNeeds(dates[1]);
assert(part.length && part.every(n => n.from < 550 && n.to > 490));
assert.equal(X.absTime({ slots: [1, 2, 5] }), '08:10-09:10, 10:10-10:40');
setup(1, [{ tid: 't_ZUHAIRA', slots: [] }]); assert.equal(X.reliefNeeds(dates[1]).length, 0);
console.log('Semua ujian relief lulus');
