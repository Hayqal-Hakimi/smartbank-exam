#!/usr/bin/env bash
# tamat.sh — penutup malam: siapkan seluruh korpus, kemudian tidurkan PC.
# Keputusan Hayqal 13 Dis: kerja mesti habis dulu; tidur hanya selepas semua
# langkah automatik selesai (baki = kalibrasi tangan Hayqal).
set -uo pipefail

AKAR="${TAMAT_AKAR:-/home/hayqal/Documents/projects/smartbank-study}"
ALAT="$AKAR/alat"
LOG="$AKAR/kerja/log-tamat.txt"
LAPOR="$AKAR/kerja/laporan-malam.txt"
MASA_TUNGGU="${TAMAT_DELAY_MIN:-10}"      # minit amaran sebelum tidur
PEKERJA="${TAMAT_PEKERJA:-3}"

mkdir -p "$AKAR/kerja"
exec >>"$LOG" 2>&1
log() { echo "[$(date +%F' '%T)] $*"; }

log "=== tamat.sh mula (delay ${MASA_TUNGGU} min) ==="

# 1. Tunggu rantaian agih yang sedang berjalan habis (jangan rebut savant/CPU).
while pgrep -f "[a]gih.py semua" >/dev/null; do sleep 60; done
log "rantaian agih tamat"

# 2. Lengkapkan setiap peringkat; ulang kalau ada yang gagal (maks 3).
for cubaan in 1 2 3; do
    MODEL_PEKERJA=4 python3 -u "$ALAT/agih.py" semua --pekerja "$PEKERJA"
    rc=$?
    log "agih semua cubaan $cubaan -> rc=$rc"
    [[ $rc -eq 0 ]] && break
    sleep 120
done

# 3. Lapis padan skema dengan model (3 lajur: 2 savant + 1 Flash).
python3 -u "$ALAT/padan_model.py"
log "padan_model rc=$?"

# 4. Kira semula pasangan + label jawapan (termasuk padanan model).
python3 -u "$ALAT/pasang.py"
log "pasang rc=$?"

# 5. Semak hasil sebelum tidur — jangan tidur atas kerja separuh siap.
{
    echo "# Laporan malam $(date +%F' '%T)"
    echo
    echo "## Peringkat"
    python3 - <<'PY'
import csv, os
AKAR = os.environ.get('TAMAT_AKAR', '/home/hayqal/Documents/projects/smartbank-study')
K = f'{AKAR}/kerja'
def baris(p):
    try:
        with open(p, newline='', encoding='utf-8') as f:
            return sum(1 for _ in csv.DictReader(f))
    except FileNotFoundError:
        return 0
def taburan(p, kol):
    try:
        with open(p, newline='', encoding='utf-8') as f:
            d = {}
            for r in csv.DictReader(f):
                d[r[kol]] = d.get(r[kol], 0) + 1
            return dict(sorted(d.items(), key=lambda x: -x[1])[:6])
    except FileNotFoundError:
        return {}
print(f'- OCR halaman      : {len([f for f in os.listdir(f"{K}/ocr")]) if os.path.isdir(f"{K}/ocr") else 0} sumber')
print(f'- sempadan unit    : {baris(f"{K}/boundary.csv")}')
print(f'- unit ditag bab   : {baris(f"{K}/bab.csv")}  auto/semakan: {taburan(f"{K}/bab.csv","status")}')
print(f'- tag model        : {baris(f"{K}/model.csv")}  model: {taburan(f"{K}/model.csv","model")}')
print(f'- pasangan skema   : {baris(f"{K}/pasangan.csv")}  kaedah: {taburan(f"{K}/pasangan.csv","kaedah")}')
print(f'- label jawapan    : {taburan(f"{K}/jawapan.csv","label")}')
print(f'- unit bank        : {baris(f"{AKAR}/bank/unit.csv")}')
PY
    echo
    echo "## Baki kerja manusia"
    echo "1. Kalibrasi 30 soalan tag tangan (precision auto-accept >=0.95)."
    echo "2. Semak unit status=semakan dalam kerja/bab.csv."
} > "$LAPOR"
log "laporan -> $LAPOR"

# 6. Tidurkan PC. Utamakan pc-off (set alarm RTC 06:00); jika tiada kebenaran
#    root tanpa prompt, guna systemctl suspend biasa.
SNOOZE="${PC_OFF_SNOOZE_BIN:-$HOME/.local/bin/pc-off-snooze}"
if [[ -x "$SNOOZE" ]]; then
    "$SNOOZE" --cancel >/dev/null 2>&1 && log "snooze dibatalkan sebelum tidur"
fi
if timeout 20 sudo -n true 2>/dev/null; then
    log "tidur: sudo -n tersedia — pc-off (RTC + tunggu agent)"
    setsid nohup sudo -n /usr/local/bin/pc-off --delay "$((MASA_TUNGGU*60))" --warn-sec 300 \
        >>"$LOG" 2>&1 </dev/null &
else
    log "tidur: tiada sudo tanpa prompt — systemctl suspend selepas ${MASA_TUNGGU} min"
    setsid nohup bash -c "sleep $((MASA_TUNGGU*60)); systemctl suspend" \
        >>"$LOG" 2>&1 </dev/null &
fi
log "=== tamat.sh selesai; PC akan tidur dalam ${MASA_TUNGGU} min ==="
