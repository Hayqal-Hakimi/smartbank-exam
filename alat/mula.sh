#!/usr/bin/env bash
# mula.sh — OCR + padan skema + sempadan + bab + lapis model untuk seluruh korpus.
#   ./mula.sh              # semua, 3 pekerja
#   ./mula.sh 4            # 4 pekerja
#   ./mula.sh 3 120        # 3 pekerja, berhenti selepas 120 minit (boleh sambung)
# Log: kerja/log-malam.txt   Keluaran: kerja/{boundary,bab,semakan,model}.csv
# Boleh dijalankan semula: OCR ikut halaman, pasangan & tag model di-cache per kertas.
set -euo pipefail
AKAR="$(cd "$(dirname "$0")/.." && pwd)"
PEKERJA="${1:-3}"
MASA="${2:-0}"
LOG="$AKAR/kerja/log-malam.txt"
mkdir -p "$AKAR/kerja"
{
  echo "=== mula $(date '+%F %T') | pekerja=$PEKERJA masa_minit=$MASA ==="
  if [ "$MASA" -gt 0 ]; then
    python3 "$AKAR/alat/agih.py" semua --pekerja "$PEKERJA" --masa-minit "$MASA"
  else
    python3 "$AKAR/alat/agih.py" semua --pekerja "$PEKERJA"
  fi
  echo "=== tamat $(date '+%F %T') ==="
} >>"$LOG" 2>&1
echo "siap — log: $LOG"
