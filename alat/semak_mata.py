"""Jana laman semakan mata: kerja/semak-mata.html (satu fail, tiada pelayan).

Input  : kerja/semak-mata.csv (dari alat/audit.py)
Keluaran: kerja/semak-mata.html — imej dirujuk terus dari bank/ melalui file://
          Jawapan disimpan dalam localStorage; butang "Muat turun CSV" mengeluarkan
          keputusan untuk diletak balik ke kerja/semak-mata.csv.

Guna:
    python3 alat/semak_mata.py
    python3 alat/semak_mata.py --masuk kerja/semak-mata.csv --keluar kerja/semak-mata.html
"""
import argparse
import csv
import json
import os
import re

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.path.dirname(ALAT)

CFG = {
    'masuk': os.environ.get('MATA_MASUK', f'{AKAR}/kerja/semak-mata.csv'),
    'keluar': os.environ.get('MATA_KELUAR', f'{AKAR}/kerja/semak-mata.html'),
    'bab': os.environ.get('MATA_BAB', f'{AKAR}/repo/lib/mock-data.ts'),
    'imej_akar': os.environ.get('MATA_IMEJ', f'{AKAR}/bank'),
}

TEMPLAT = """<!doctype html>
<html lang="ms"><head><meta charset="utf-8">
<title>Semak mata — SmartBank</title>
<style>
  :root { color-scheme: dark; --bg:#11151c; --panel:#1a212b; --line:#2b3644;
          --txt:#e6edf6; --dima:#8fa1b8; --ok:#2ea043; --bad:#c4472c;
          --warn:#b98a1e; --neu:#2f81f7; }
  * { box-sizing:border-box; }
  body { margin:0; font:15px/1.5 system-ui,sans-serif; background:var(--bg); color:var(--txt); }
  header { display:flex; gap:16px; align-items:center; padding:10px 16px;
           border-bottom:1px solid var(--line); background:var(--panel); position:sticky; top:0; z-index:5; }
  header b { font-size:14px; letter-spacing:.02em; }
  .prog { flex:1; height:8px; background:#0b0f14; border-radius:9px; overflow:hidden; }
  .prog i { display:block; height:100%; width:0; background:var(--ok); transition:width .2s; }
  #kira { font-variant-numeric:tabular-nums; color:var(--dima); font-size:13px; }
  main { display:grid; grid-template-columns:minmax(0,1fr) 380px; height:calc(100vh - 49px); }
  #gambar { position:relative; background:#0b0f14; overflow:auto; text-align:center; padding:6px; }
  #gambar figure { margin:0 0 10px; }
  #gambar img { max-width:100%; height:auto; cursor:zoom-in; display:block; margin:0 auto; }
  #gambar img.zoom { max-width:none; cursor:zoom-out; }
  #gambar figcaption { font:600 11px ui-monospace,monospace; color:var(--dima); padding:4px 0; }
  aside { border-left:1px solid var(--line); padding:14px 16px; overflow:auto; background:var(--panel); }
  .unit { font:600 13px/1.4 ui-monospace,monospace; color:var(--dima); word-break:break-all; }
  h2 { font-size:17px; margin:10px 0 4px; }
  .bab { font:600 15px/1.35 ui-monospace,monospace; color:#9ad1ff; }
  .babkecil { color:var(--dima); font-size:12px; }
  .meta { display:flex; flex-wrap:wrap; gap:6px; margin:10px 0; }
  .cip { font-size:12px; padding:2px 8px; border-radius:20px; border:1px solid var(--line); color:var(--dima); }
  .cip.merah { color:#ffb4a4; border-color:#6b2b1e; }
  .sebab { font-size:12px; color:#ffd479; margin:8px 0 14px; }
  .btn { display:flex; justify-content:space-between; gap:8px; width:100%; margin-bottom:8px;
         padding:11px 13px; border-radius:9px; border:1px solid var(--line);
         background:#131a23; color:var(--txt); font:600 14px/1; cursor:pointer; text-align:left; }
  .btn:hover { border-color:#3b4b60; }
  .btn kbd { font:600 11px ui-monospace,monospace; color:var(--dima); }
  .btn[data-pilih] { border-color:var(--neu); background:#16263c; }
  .btn.ok[data-pilih] { border-color:var(--ok); background:#12281a; }
  .btn.salah[data-pilih] { border-color:var(--bad); background:#2a1512; }
  select, input[type=text] { width:100%; padding:8px; margin-bottom:8px; border-radius:8px;
         border:1px solid var(--line); background:#131a23; color:var(--txt); }
  .nav { display:flex; gap:8px; margin-top:12px; }
  .nav button { flex:1; padding:9px; border-radius:8px; border:1px solid var(--line);
                background:#131a23; color:var(--txt); cursor:pointer; font-weight:600; }
  .siap { color:var(--ok); font-size:12px; }
  .hint { color:var(--dima); font-size:12px; margin-top:14px; }
  #tamat { display:none; padding:40px; text-align:center; }
</style></head><body>
<header>
  <b>Semak mata</b>
  <div class="prog"><i id="bar"></i></div>
  <span id="kira"></span>
  <button class="nav" style="width:auto" id="muat">Muat turun CSV</button>
</header>
<main>
  <div id="gambar"></div>
  <aside>
    <div class="unit" id="uid"></div>
    <h2 id="kertas"></h2>
    <div class="bab" id="bab"></div>
    <div class="babkecil" id="babsamping"></div>
    <div class="meta" id="meta"></div>
    <div class="sebab" id="sebab"></div>
    <div class="btn ok" data-pilih="betul" tabindex="0">Betul semua <kbd>1</kbd></div>
    <div class="btn salah" data-pilih="bab" tabindex="0">Bab salah <kbd>2</kbd></div>
    <div class="btn salah" data-pilih="sempadan" tabindex="0">Sempadan salah <kbd>3</kbd></div>
    <div class="btn salah" data-pilih="markah" tabindex="0">Markah salah <kbd>4</kbd></div>
    <div class="btn" data-pilih="ragu" tabindex="0">Tak pasti <kbd>5</kbd></div>
    <div id="kotakbab" style="display:none">
      <select id="babbetul"><option value="">— bab betul —</option></select>
    </div>
    <input type="text" id="nota" placeholder="nota (pilihan)">
    <div class="nav">
      <button id="undur">← Sebelum</button>
      <button id="maju">Seterusnya →</button>
    </div>
    <div class="siap" id="siap"></div>
    <div class="hint">1 Betul · 2 Bab · 3 Sempadan · 4 Markah · 5 Tak pasti · →/← navigasi · klik imej untuk zoom</div>
  </aside>
</main>
<div id="tamat"><h2>Selesai.</h2><p>Tekan "Muat turun CSV", kemudian simpan ke <code>kerja/semak-mata-hasil.csv</code>.</p></div>
<script>
const DATA = __DATA__;
const BAB = __BAB__;
const KUNCI = 'semak-mata-v1';
let jawab = JSON.parse(localStorage.getItem(KUNCI) || '{}');
let i = 0;

const $ = (s) => document.querySelector(s);
const simpan = () => localStorage.setItem(KUNCI, JSON.stringify(jawab));

function lukisBab() {
  const sel = $('#babbetul');
  for (const [kod, nama] of Object.entries(BAB)) {
    const o = document.createElement('option');
    o.value = kod; o.textContent = kod + ' — ' + nama;
    sel.appendChild(o);
  }
}

function papar() {
  const d = DATA[i];
  if (!d) { $('#tamat').style.display='block'; return; }
  $('#tamat').style.display='none';
  const kotak = $('#gambar'); kotak.innerHTML='';
  (d.srcs && d.srcs.length ? d.srcs : ['']).forEach((src, n) => {
    const fig = document.createElement('figure');
    const img = document.createElement('img');
    img.src = src;
    img.alt = d.unit_id + ' halaman ' + (n+1);
    img.onerror = () => { img.replaceWith(Object.assign(document.createElement('div'),
        {textContent: 'Imej tidak jumpa: ' + src, style:'padding:40px;color:#c4472c'})); };
    img.onclick = () => img.classList.toggle('zoom');
    const cap = document.createElement('figcaption');
    cap.textContent = 'halaman ' + (n+1) + '/' + d.srcs.length;
    fig.appendChild(cap); fig.appendChild(img);
    kotak.appendChild(fig);
  });
  kotak.scrollTop = 0;
  $('#uid').textContent = d.unit_id;
  $('#kertas').textContent = d.kertas;
  $('#bab').textContent = d.bab_utama;
  $('#babsamping').textContent = d.bab_sampingan ? 'sampingan: ' + d.bab_sampingan : '';
  $('#meta').innerHTML = '';
  const cip = (t, k) => { const e=document.createElement('span'); e.className='cip'+(k?' '+k:''); e.textContent=t; return e; };
  $('#meta').appendChild(cip(d.jenis));
  const mk = parseInt(d.markah || '0', 10);
  const mkSah = mk > 0 && mk <= 15 && !(d.status || '').includes('markah-besar');
  $('#meta').appendChild(cip(mkSah ? mk + ' markah' : 'markah tidak pasti', mkSah ? '' : 'merah'));
  if (d.jawapan) $('#meta').appendChild(cip('jawapan: ' + d.jawapan,
      (d.jawapan==='tiada')?'merah':''));
  $('#meta').appendChild(cip('skor ' + d.skor));
  $('#sebab').textContent = d.sebab ? 'sebab dipilih: ' + d.sebab.replace(/\\|/g, ' · ') : '';
  const j = jawab[d.unit_id] || {};
  document.querySelectorAll('[data-pilih]').forEach(b =>
    b.toggleAttribute('data-pilih-aktif', b.dataset.pilih === j.keputusan));
  document.querySelectorAll('[data-pilih]').forEach(b =>
    b.style.outline = (b.dataset.pilih === j.keputusan) ? '2px solid #2f81f7' : 'none');
  $('#kotakbab').style.display = (j.keputusan === 'bab') ? 'block' : 'none';
  $('#babbetul').value = j.bab_betul || '';
  $('#nota').value = j.nota || '';
  const n = Object.values(jawab).filter(x => x.keputusan).length;
  $('#kira').textContent = (i+1) + '/' + DATA.length + '  ·  ' + n + ' dijawab';
  $('#bar').style.width = (n / DATA.length * 100) + '%';
  $('#siap').textContent = j.keputusan ? 'disimpan: ' + j.keputusan : '';
}

function pilih(k) {
  const d = DATA[i];
  jawab[d.unit_id] = { ...(jawab[d.unit_id]||{}), keputusan: k,
                       bab_betul: (k==='bab'? ($('#babbetul').value || '') : ''),
                       nota: $('#nota').value };
  simpan(); papar();
  if (k === 'betul' || k === 'ragu') { maju(); }
  else if (k === 'bab') { $('#kotakbab').style.display='block'; $('#babbetul').focus(); }
}

function maju() { if (i < DATA.length-1) { i++; papar(); } }
function undur() { if (i > 0) { i--; papar(); } }

document.querySelectorAll('[data-pilih]').forEach(b =>
  b.addEventListener('click', () => pilih(b.dataset.pilih)));
$('#maju').onclick = maju;
$('#undur').onclick = undur;
$('#babbetul').onchange = () => { const d=DATA[i]; jawab[d.unit_id] = {...(jawab[d.unit_id]||{}),
  keputusan:'bab', bab_betul:$('#babbetul').value, nota:$('#nota').value}; simpan(); };
$('#nota').onchange = () => { const d=DATA[i]; jawab[d.unit_id] = {...(jawab[d.unit_id]||{}),
  nota:$('#nota').value}; simpan(); };

document.addEventListener('keydown', (e) => {
  if (['INPUT','SELECT'].includes(document.activeElement.tagName)) return;
  const peta = {'1':'betul','2':'bab','3':'sempadan','4':'markah','5':'ragu'};
  if (peta[e.key]) { e.preventDefault(); pilih(peta[e.key]); }
  if (e.key === 'ArrowRight') maju();
  if (e.key === 'ArrowLeft') undur();
});

$('#muat').onclick = () => {
  const baris = [['unit_id','keputusan','bab_betul','nota']];
  for (const d of DATA) {
    const j = jawab[d.unit_id];
    if (!j || !j.keputusan) continue;
    baris.push([d.unit_id, j.keputusan, j.bab_betul||'', (j.nota||'').replace(/[\\n\\r]+/g,' ')]);
  }
  const csv = baris.map(r => r.map(x => '"' + String(x).replace(/"/g,'""') + '"').join(',')).join('\\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  a.download = 'semak-mata-hasil.csv';
  a.click();
};

lukisBab(); papar();
</script></body></html>
"""


def nama_bab(path):
    if not os.path.exists(path):
        return {}
    teks = open(path, encoding='utf-8').read()
    return dict(re.findall(r"kod:\s*'([^']+)',\s*nama:\s*'([^']+)'", teks))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--masuk', default=CFG['masuk'])
    ap.add_argument('--keluar', default=CFG['keluar'])
    a = ap.parse_args()

    baris = list(csv.DictReader(open(a.masuk, encoding='utf-8')))
    if not baris:
        print(f'{a.masuk} kosong — jalankan alat/audit.py dahulu')
        return
    # Laluan imej mesti relatif kepada folder HTML, bukan akar projek.
    akar_imej = os.path.relpath(CFG['imej_akar'], os.path.dirname(os.path.abspath(a.keluar)))
    data = []
    for r in baris:
        imej = (r.get('imej') or '').strip()
        data.append({
            'unit_id': r['unit_id'], 'kertas': r['kertas'], 'jenis': r.get('jenis', ''),
            'bab_utama': r.get('bab_utama', ''), 'bab_sampingan': r.get('bab_sampingan', ''),
            'markah': r.get('markah', ''), 'jawapan': r.get('jawapan', ''),
            'skor': r.get('skor', ''), 'sebab': r.get('sebab', ''),
            'status': r.get('status', ''),
            # Semua halaman unit — markah hanya boleh disemak jika semua halaman
            # (tempat markah dicetak) kelihatan.
            'srcs': [f'{akar_imej}/{h}' for h in imej.split(';') if h.strip()],
        })
    html = (TEMPLAT
            .replace('__DATA__', json.dumps(data, ensure_ascii=False))
            .replace('__BAB__', json.dumps(nama_bab(CFG['bab']), ensure_ascii=False)))
    with open(a.keluar, 'w', encoding='utf-8') as f:
        f.write(html)
    print(f'{a.keluar}: {len(data)} unit, {os.path.getsize(a.keluar)/1024:.0f} KB')


if __name__ == '__main__':
    main()
