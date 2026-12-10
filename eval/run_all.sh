#!/bin/bash
# Re-run the 13 proof scripts against a running server.
#   BASE=http://localhost:3000 ./eval/run_all.sh [outdir]
# Each script is posted with refresh:true (bypasses the cache) and plant_old:true.
# Note: the Gemini free tier (500 requests/day per model) is enough for only ~60-80 runs/day.
BASE=${BASE:-http://localhost:3000}
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${1:-$HERE/results_new}; mkdir -p "$OUT"
for f in "$HERE"/scripts/*.json; do
  n=$(basename "$f" .json)
  python3 -c "import json,sys;d=json.load(open(sys.argv[1]));d['refresh']=True;print(json.dumps(d))" "$f" > "$OUT/_body.json"
  echo "== $n"; curl -s -m 280 -w "HTTP %{http_code} %{time_total}s\n" -X POST "$BASE/api/v1/assets" -H 'Content-Type: application/json' -d @"$OUT/_body.json" -o "$OUT/out_$n.json"
  sleep 12
done; rm -f "$OUT/_body.json"
