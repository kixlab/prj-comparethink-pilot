#!/usr/bin/env bash
# Generates tasks/local/realtravel-san-francisco.json (git-ignored) for the San Francisco trip task.
# Downloads the pinned TravelPlanner and RealTravel (PTS) source files into a temporary folder,
# builds the attraction file, and checks it against the SHA-256 in the committed task.
# Usage: npm run data:realtravel
set -euo pipefail
TP_COMMIT=8736504ecfc31b7f8b7e40122873c337e83fff7c
PTS_COMMIT=acaae87d6f32070c322191b5705bff87ce658d1b
ROW=18
BUDGET=1800
cd "$(dirname "$0")/.."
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
