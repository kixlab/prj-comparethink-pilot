import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import blocksworldData from "./blocksworld-instance-2.json";
import travelPlannerData from "./travelplanner-validation-row-0.json";
import realTravelData from "./travelplanner-realtravel-row-18.json";
import liveIdeaData from "./liveideabench-kixlab.json";
import type {
  BlocksworldTask,
  LiveIdeaTask,
  TravelPlannerTask,
  Task,
  TaskCatalog,
} from "./types";

// One task per keyword, so the keyword is fixed in config_id like any other task content.
const { task_id_prefix, keywords, ...liveIdeaCommon } = liveIdeaData;
const liveIdeaTasks: LiveIdeaTask[] = keywords.map(({ slug, keyword }) => ({
  ...liveIdeaCommon,
  task_id: `${task_id_prefix}-${slug}`,
  kind: "liveidea",
  keyword,
  source: { ...liveIdeaCommon.source, instance_id: keyword },
}));

/**
 * Adds the locally generated RealTravel attractions and reviews (not in Git: no redistribution
 * license). The file must match the SHA-256 recorded in the committed task, so every server
 * serves the same task content and config_id.
 */
export function withLocalAttractions(task: TravelPlannerTask): {
  task: TravelPlannerTask;
  unavailable?: string;
} {
  const data = task.attraction_data;
  if (!data) return { task };
  // Licensed data is generated on each machine (see README); `build` keeps the exact provenance.
  const setup = `Run "npm run data:realtravel" in the app folder, then restart the server.`;
  const missing = `The attraction data for this task (${data.file}) is not on this server. ${setup}`;
  let bytes: Buffer;
  try {
    bytes = readFileSync(resolve(process.cwd(), data.file));
  } catch {
    return { task, unavailable: missing };
  }
  if (createHash("sha256").update(bytes).digest("hex") !== data.sha256)
    return {
      task,
      unavailable: `${data.file} does not match this task version (SHA-256 differs). ${setup}`,
    };
  const local = JSON.parse(bytes.toString("utf8"));
  return {
    task: {
      ...task,
      reference_information: {
        [data.section_title]: local.attractions,
        ...task.reference_information,
      },
      attraction_reviews: local.reviews,
    },
  };
}
const realTravel = withLocalAttractions({
  ...realTravelData,
  kind: "travelplanner",
} as TravelPlannerTask);
/** Task IDs that cannot be started here, with the reason shown to the researcher. */
export const unavailableTasks: ReadonlyMap<string, string> = new Map(
  realTravel.unavailable
    ? [[realTravel.task.task_id, realTravel.unavailable]]
    : [],
);

export const tasks: readonly Task[] = [
  ...liveIdeaTasks,
  realTravel.task,
  // Replaced by the RealTravel trip above; kept for task links, old sessions and the automated suite.
  { ...travelPlannerData, kind: "travelplanner" } satisfies TravelPlannerTask,
  // Retired from the task menu; kept so task links, old sessions and the automated suite still resolve it.
  { ...blocksworldData, kind: "blocksworld" } satisfies BlocksworldTask,
];
const hiddenKinds: readonly Task["kind"][] = ["blocksworld"];
const hiddenTaskIds: readonly string[] = ["travelplanner-validation-row-0"];
export const defaultTask = tasks[0];
const summaries: Record<Task["kind"], string> = {
  liveidea: "LiveIdeaBench · write one research idea from a keyword.",
  travelplanner:
    "TravelPlanner · prepare a 3-day itinerary using supplied travel data.",
  blocksworld: "PlanBench · move blocks to a goal state.",
};
const summary = (task: Task) =>
  task.kind === "travelplanner" && task.attraction_data
    ? "Trip planning · plan your own 3-day trip with real attraction reviews."
    : summaries[task.kind];
export const taskCatalog: TaskCatalog = {
  default_task_id: defaultTask.task_id,
  tasks: tasks.map((task) => ({
    task_id: task.task_id,
    kind: task.kind,
    title: task.title,
    summary: summary(task),
    ...(task.kind === "liveidea" ? { keyword: task.keyword } : {}),
    ...(hiddenKinds.includes(task.kind) || hiddenTaskIds.includes(task.task_id)
      ? { hidden: true }
      : {}),
    ...(unavailableTasks.has(task.task_id)
      ? { unavailable: unavailableTasks.get(task.task_id) }
      : {}),
  })),
};
// A dedicated context builder keeps source metadata and future researcher-only fields out of model instructions.
export function taskContext(task: Task) {
  const common = {
    task_id: task.task_id,
    kind: task.kind,
    description: task.description,
    participant_instruction: task.participant_instruction,
    final_instruction: task.final_instruction,
  };
  if (task.kind === "blocksworld")
    return {
      ...common,
      actions: task.actions,
      rules: task.rules,
      initial_state: task.initial_state,
      goal_state: task.goal_state,
    };
  if (task.kind === "liveidea")
    return {
      ...common,
      keyword: task.keyword,
      criteria: task.criteria,
      word_limit: task.word_limit,
    };
  return {
    ...common,
    query: task.query,
    trip_details: task.trip_details,
    reference_notice: task.reference_notice,
    reference_information: task.reference_information,
    planning_rules: task.planning_rules,
  };
}
