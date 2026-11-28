"""Build the San Francisco trip task: a TravelPlanner request with RealTravel attractions and reviews.

Usage:
  python3 scripts/importRealTravel.py validation.csv validation_ref_info.jsonl TRAVELPLANNER_COMMIT ROW_INDEX PTS_DIR PTS_COMMIT [BUDGET] [--local-only]

To set up a machine, run `npm run data:realtravel` instead: it downloads the pinned sources and
calls this script with --local-only.

BUDGET (optional) replaces the request's budget for participants and the AI, so that the trip leaves
room for personal choices instead of a near-unique cheapest plan. The original request and budget
stay in task["original"] and the change is recorded in source.changes.

PTS_DIR is a checkout (or download) of https://github.com/cliftclift/PTS at PTS_COMMIT containing
  database/attractions/attractions.csv
  data_process/2-poi_data_process/meta-city-all-attraction-19976.jsonl
  data_process/2-poi_data_process/10_selected_reviews.json

Writes two files:
  tasks/<task_id>.json              committed: TravelPlanner request, flights, stays, restaurants (CC BY 4.0)
                                    and the SHA-256 of the attraction file below.
  tasks/local/realtravel-<city>.json NOT committed (git-ignored): Google Local attraction metadata and
                                    visitor reviews via RealTravel. Neither source states a license
                                    permitting redistribution, so this file is generated on each machine.
Do not commit the raw datasets.
"""
import ast
import csv
import hashlib
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from importTravelPlanner import EVALUATION_COMMIT, extract  # noqa: E402

TASK_VERSION = "2.1.0"
PTS_FILES = {
    "attractions": "database/attractions/attractions.csv",
    "metadata": "data_process/2-poi_data_process/meta-city-all-attraction-19976.jsonl",
    "reviews": "data_process/2-poi_data_process/10_selected_reviews.json",
}
PTS_ATTRIBUTION = (
    "Zijian Shao, Jiancan Wu, Weijian Chen, and Xiang Wang. Personal Travel Solver: A Preference-Driven "
    "LLM-Solver System for Travel Planning. ACL 2025. RealTravel dataset, https://github.com/cliftclift/PTS. "
    "Attraction metadata and reviews originate from the Google Local dataset (Jiacheng Li, Jingbo Shang, and "
    "Julian McAuley. UCTopic. ACL 2022; An Yan, Zhankui He, Jiacheng Li, Tianyang Zhang, and Julian McAuley. "
    "Personalized Showcases. SIGIR 2023)."
)
PTS_LICENSE = (
    "No license is stated by the PTS repository or the Google Local dataset pages (checked 2026-11-28). "
    "The data is used for research and is not redistributed in the app repository."
)
PLANNING_RULES = [
    {"rule": "Plan the trip as if you were taking it yourself: choose what suits your own interests and travel style. There is no single correct itinerary."},
    {"rule": "Use the supplied travel data. Flights, accommodations, and restaurants are fixed benchmark data; treat them as complete and correct for this trip. You do not need to check real-world availability, current prices, or websites."},
    {"rule": "Attractions are real places in San Francisco. Their details and visitor reviews come from Google Maps (collected up to 2021); reviews are past visitors' opinions, not current information."},
    {"rule": "Some accommodation and restaurant names mention other places (for example, Brooklyn). The benchmark assigned them to this city, so use the City column as given."},
    {
        "rule": "The total cost counts transportation, meals, and accommodation.",
        "details": [
            "Flights: the listed price per person.",
            "Self-driving or taxi: the listed cost.",
            "Meals: the restaurant's Average Cost per person, for each meal you include.",
            "Accommodation: the listed price is per night; count it once for each night you stay.",
        ],
    },
    {"rule": "Attraction admission and travel within the city are not counted in the budget."},
]


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def joined(values):
    return ", ".join(str(v) for v in values) if values else None


def attraction_rows(pts_dir, city):
    pts = Path(pts_dir)
    csv.field_size_limit(100_000_000)
    with (pts / PTS_FILES["attractions"]).open(newline="", encoding="utf-8") as stream:
        listed = [row for row in csv.DictReader(stream) if row["City"] == city]
    if not listed:
        raise ValueError(f"RealTravel lists no attractions for {city}")
    metadata, reviews = {}, {}
    with (pts / PTS_FILES["metadata"]).open(encoding="utf-8") as stream:
        for line in stream:
            item = json.loads(line)
            metadata[item["gmap_id"]] = item
    with (pts / PTS_FILES["reviews"]).open(encoding="utf-8") as stream:
        for line in stream:
            item = json.loads(line)
            reviews[item["gmap_id"]] = item["review_attraction"]
    rows, review_map = [], {}
    for number, listed_row in enumerate(listed, start=1):
        gmap_id = listed_row["gmap_id"]
        meta = metadata.get(gmap_id)
        if meta is None or meta.get("city") != city:
            raise ValueError(f"Missing or mismatched metadata for {gmap_id}")
        attraction_id = f"A{number:03d}"
        supplied = [
            {"rating": r["rating"], "text": r["text"]}
            for r in reviews.get(gmap_id, [])
            if isinstance(r.get("text"), str) and r["text"].strip()
        ]
        for review in supplied:
            if set(review) != {"rating", "text"} or not isinstance(review["rating"], (int, float)):
                raise ValueError("Unexpected review fields")
        review_map[attraction_id] = supplied
        misc = meta.get("MISC") or {}
        rows.append({
            "ID": attraction_id,
            "Name": meta["name"],
            "Category": joined(meta.get("category") or []),
            "Rating": meta.get("avg_rating"),
            "Google reviews": meta.get("num_of_reviews"),
            "Reviews supplied": len(supplied),
            "Price": meta.get("price"),
            "Description": meta.get("description"),
            "Address": meta.get("address"),
            "Hours": "; ".join(f"{day} {time}" for day, time in meta["hours"]) if meta.get("hours") else None,
            "Features": "; ".join(f"{key}: {', '.join(values)}" for key, values in misc.items()) or None,
            "Latitude": meta.get("latitude"),
            "Longitude": meta.get("longitude"),
            "Source ID": gmap_id,
        })
    return rows, review_map


def build(csv_path, reference_path, tp_commit, row_index, pts_dir, pts_commit, budget=None):
    if not re.fullmatch(r"[0-9a-f]{40}", pts_commit):
        raise ValueError("A full PTS commit is required")
    base = extract(csv_path, reference_path, tp_commit, row_index)
    fields = base["original"]["fields"]
    if fields["visiting_city_number"] != 1:
        raise ValueError("Only single-city trips are supported")
    city = fields["dest"]
    rows, reviews = attraction_rows(pts_dir, city)
    attraction_title = f"Attractions in {city}"
    reference = {k: v for k, v in base["reference_information"].items() if k != attraction_title}
    if len(reference) != len(base["reference_information"]) - 1:
        raise ValueError("The TravelPlanner row has no attraction section to replace")
    query, trip_details, budget_change = base["query"], base["trip_details"], []
    if budget is not None and budget != fields["budget"]:
        old = f"${fields['budget']:,}"
        candidates = [old, f"${fields['budget']}"]
        matches = [c for c in candidates if c in query]
        if len(matches) < 1 or query.count(matches[0]) != 1:
            raise ValueError(f"The request must state the budget {old} exactly once")
        query = query.replace(matches[0], f"${budget:,}")
        trip_details = [
            {**d, "value": f"${budget:,}"} if d["label"] == "Budget" else d for d in trip_details
        ]
        budget_change = [
            f"Raised the budget from ${fields['budget']:,} to ${budget:,} for participants and the AI (request text and trip details). "
            f"With ${fields['budget']:,}, only 1-3 of the 7 stays allowed for 2 nights fit with typical flights and meals, which made the plan close to a single cheapest answer; "
            f"${budget:,} leaves room for preference-driven choices while staying a constraint. The original request and budget are kept in original."
        ]
    slug = re.sub(r"[^a-z0-9]+", "-", city.lower()).strip("-")
    local_name = f"realtravel-{slug}.json"
    local = {
        "schema_version": "comparethink-realtravel-attractions-v1",
        "city": city,
        "section_title": attraction_title,
        "source": {
            "repository": "https://github.com/cliftclift/PTS",
            "commit": pts_commit,
            "files": {key: {"path": path, "sha256": sha256(Path(pts_dir) / path)} for key, path in PTS_FILES.items()},
            "attribution": PTS_ATTRIBUTION,
            "license": PTS_LICENSE,
            "notes": "Reviews are the dataset's selected reviews (up to 10 per attraction), star rating and text only; no reviewer names or IDs.",
        },
        "attractions": rows,
        "reviews": reviews,
    }
    local_bytes = (json.dumps(local, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()
    task = {
        **base,
        "task_id": f"travelplanner-realtravel-row-{row_index}",
        "version": TASK_VERSION,
        "title": f"{city} trip planning task",
        "description": f"Plan your own {fields['days']}-day trip to {city} with the supplied travel data and real visitor reviews of attractions. You may chat with the AI while working on the task.",
        "participant_instruction": "Imagine you are taking this trip yourself. Read the travel request, then browse the travel options and the attractions' visitor reviews. Choose places that suit your own interests and travel style. You may chat with the AI freely while preparing a day-by-day itinerary. Submit your final itinerary yourself when you are finished.",
        "query": query,
        "trip_details": trip_details,
        "reference_notice": "Flights, accommodations, and restaurants are fixed TravelPlanner benchmark data. Attractions are real places with visitor reviews from Google Maps, via RealTravel. You and the AI have the same data; the AI looks up an attraction's reviews when it needs them.",
        "reference_information": reference,
        "planning_rules": PLANNING_RULES,
        "attraction_data": {
            "file": f"tasks/local/{local_name}",
            "sha256": hashlib.sha256(local_bytes).hexdigest(),
            "section_title": attraction_title,
            "attractions": len(rows),
            "reviews": sum(len(v) for v in reviews.values()),
            "build": f"python3 scripts/importRealTravel.py validation.csv validation_ref_info.jsonl {tp_commit} {row_index} <PTS_DIR> {pts_commit}"
            + (f" {budget}" if budget is not None else ""),
        },
    }
    task["source"] = {
        **base["source"],
        "changes": base["source"]["changes"][:-1] + [
            f"Replaced the {len(base['reference_information'][attraction_title])} TravelPlanner attractions with the {len(rows)} RealTravel (PTS, ACL 2025) attractions for {city}, "
            f"with Google Local metadata and up to 10 visitor reviews each (cliftclift/PTS commit {pts_commit}). No RealTravel user profile or preference is used.",
            "Participants plan the trip for themselves using their own preferences instead of a given traveler profile.",
            *budget_change,
            "Attraction reviews are shown in full to the participant; the AI receives attraction details and reads reviews through a lookup tool.",
            "Planning rules shown to both participant and AI; the total cost follows get_total_cost() in the official evaluation/hard_constraint.py "
            f"(OSU-NLP-Group/TravelPlanner commit {EVALUATION_COMMIT}), which matches the PTS cost constraint (flights, accommodation, dining).",
        ],
        "secondary_sources": [{
            "repository": "https://github.com/cliftclift/PTS",
            "commit": pts_commit,
            "paper": "https://aclanthology.org/2025.acl-long.1339/",
            "attribution": PTS_ATTRIBUTION,
            "license": PTS_LICENSE,
        }],
    }
    return task, local_name, local_bytes


if __name__ == "__main__":
    # --local-only: write only tasks/local/ and check it against the committed task (used by
    # `npm run data:realtravel` on each machine; the committed task file is left untouched).
    local_only = "--local-only" in sys.argv
    args = [a for a in sys.argv[1:] if a != "--local-only"]
    if len(args) not in (6, 7):
        raise SystemExit(__doc__)
    csv_path, reference_path, tp_commit, row, pts_dir, pts_commit = args[:6]
    budget = int(args[6]) if len(args) == 7 else None
    task, local_name, local_bytes = build(csv_path, reference_path, tp_commit, int(row), pts_dir, pts_commit, budget)
    root = Path(__file__).resolve().parent.parent / "tasks"
    data = task["attraction_data"]
    if local_only:
        committed = json.loads((root / f"{task['task_id']}.json").read_text(encoding="utf-8"))
        if committed["attraction_data"]["sha256"] != data["sha256"]:
            raise SystemExit(
                f"The generated attractions do not match tasks/{task['task_id']}.json "
                f"(SHA-256 {data['sha256']} != {committed['attraction_data']['sha256']}). Nothing was written."
            )
    (root / "local").mkdir(exist_ok=True)
    (root / "local" / local_name).write_bytes(local_bytes)
    if local_only:
        print(f"Wrote {data['file']} ({data['attractions']} attractions, {data['reviews']} reviews); it matches the committed task.")
    else:
        (root / f"{task['task_id']}.json").write_text(
            json.dumps(task, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8"
        )
        print(f"Wrote tasks/{task['task_id']}.json and {data['file']} ({data['attractions']} attractions, {data['reviews']} reviews).")
