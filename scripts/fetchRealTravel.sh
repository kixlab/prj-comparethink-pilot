#!/usr/bin/env bash
# Generates tasks/local/realtravel-san-francisco.json (git-ignored) for the San Francisco trip task.
# Downloads the pinned TravelPlanner and RealTravel (PTS) source files into a temporary folder,
# builds the attraction file, and checks it against the SHA-256 in the committed task.
#
#   npm run data:realtravel                       always regenerate (fails on error)
#   bash scripts/fetchRealTravel.sh --if-missing  skip when the file is already correct; on error,
#                                                 warn and exit 0 (runs before dev, build and test)
set -Eeuo pipefail  # -E: the warning trap also covers failures inside functions
TP_COMMIT=8736504ecfc31b7f8b7e40122873c337e83fff7c
PTS_COMMIT=acaae87d6f32070c322191b5705bff87ce658d1b
ROW=18
BUDGET=1800
TASK=tasks/travelplanner-realtravel-row-18.json
cd "$(dirname "$0")/.."

if [ "${1:-}" = "--if-missing" ]; then
  if python3 - "$TASK" <<'PY' 2>/dev/null; then
import hashlib, json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))["attraction_data"]
with open(data["file"], "rb") as f:
    sys.exit(0 if hashlib.sha256(f.read()).hexdigest() == data["sha256"] else 1)
PY
    exit 0
  fi
  echo "San Francisco trip: attraction data missing or outdated; generating it ..."
  trap 'echo "WARNING: could not generate the San Francisco trip attraction data. That task stays unavailable until \"npm run data:realtravel\" succeeds (needs python3, curl and internet access)." >&2; exit 0' ERR
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fetch() { curl --fail --silent --show-error --location --retry 3 "$1" -o "$2"; }
echo "Downloading TravelPlanner validation data ($TP_COMMIT) ..."
fetch "https://huggingface.co/datasets/osunlp/TravelPlanner/resolve/$TP_COMMIT/validation.csv" "$work/validation.csv"
fetch "https://huggingface.co/datasets/osunlp/TravelPlanner/resolve/$TP_COMMIT/validation_ref_info.jsonl" "$work/validation_ref_info.jsonl"
echo "Downloading RealTravel attractions and reviews ($PTS_COMMIT) ..."
for file in \
  database/attractions/attractions.csv \
  data_process/2-poi_data_process/meta-city-all-attraction-19976.jsonl \
  data_process/2-poi_data_process/10_selected_reviews.json; do
  mkdir -p "$work/pts/$(dirname "$file")"
  fetch "https://raw.githubusercontent.com/cliftclift/PTS/$PTS_COMMIT/$file" "$work/pts/$file"
done
python3 scripts/importRealTravel.py "$work/validation.csv" "$work/validation_ref_info.jsonl" \
  "$TP_COMMIT" "$ROW" "$work/pts" "$PTS_COMMIT" "$BUDGET" --local-only
