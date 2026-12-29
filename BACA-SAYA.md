# Sistem Jadual Waktu & Relief (2027)

## Cara buka
Klik dua kali **Buka-Jadual.bat**. Pelayar akan buka http://localhost:8765. Jangan tutup tetingkap hitam (pelayan) semasa guna app.
Perlu Python dipasang. Jangan buka `index.html` terus (file://).

## Data awal
App dimuatkan dengan data **JADUAL B 2027** (37 guru, 18 kelas 1B–6G) dan bilangan waktu helaian **38 minggu**. Jadual semasa sekolah (`js/jadual-semasa.js`) dimuat sekali.
Butiran dan andaian: lihat `KEPERLUAN-2027.md`.

## Aliran kerja
1. **Tetapan**: nama sekolah, masa mula, rehat setiap kumpulan, bilangan waktu sehari.
2. **Kalkulator**: semak waktu seminggu (formula Excel: ROUNDUP(jam/minggu × 2)). Tekan "Selaraskan" jika angka diubah.
3. **Guru / Pelajaran**: ubah agihan. Pelajaran dengan beberapa kelas = kelas gabung serentak (PI/PM, BA/BC, Tasmik).
4. **Jadual**: tekan **Jana Automatik**. Betulkan dengan klik kad → klik petak hijau, atau seret & lepas. Kunci kad yang tidak boleh berubah.
5. **Cetak**: jadual kelas, guru, induk (A4 melintang).
6. **Relief**: pilih tarikh, tambah guru tidak hadir, **Agih automatik**, salin teks WhatsApp atau cetak slip.

## Sandaran
Data disimpan dalam pelayar sahaja. Guna **Data → Muat turun sandaran** dengan kerap, dan **Pulihkan dari fail** di PC lain.
