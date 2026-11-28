import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { loadTsBundle } from "../scripts/loadTsBundle.mjs";

// Needs tasks/local/realtravel-san-francisco.json (git-ignored); see scripts/importRealTravel.py.
const { tasks, taskCatalog, taskContext, withLocalAttractions } =
  await loadTsBundle("tasks/registry.ts", "node");
const {
  makeConfiguration,
  providerPayload,
  pilotPlugin,
  lookUpReviews,
  MAX_TOOL_ROUNDS,
  MAX_REVIEW_IDS,
} = await loadTsBundle("server/pilotPlugin.ts", "node");
const { localizeTask } = await loadTsBundle("tasks/localization.ts", "node");
const { messagesFromEvents } = await loadTsBundle(
  "src/pilot/export.ts",
  "node",
);

const committed = JSON.parse(
  readFileSync("tasks/travelplanner-realtravel-row-18.json", "utf8"),
);
const trip = tasks.find((t) => t.task_id === committed.task_id);
const env = { OPENAI_API_KEY: "test-secret", OPENAI_MODEL: "pinned" };
const config = makeConfiguration(env, "v", "c", trip);
const attractions = trip.reference_information["Attractions in San Francisco"];
const firstReview = trip.attraction_reviews.A001[0].text;

test("the San Francisco trip replaces TravelPlanner in the menu and adds 200 real attractions with reviews from a verified local file", () => {
  const options = taskCatalog.tasks.filter((t) => t.kind === "travelplanner");
  assert.equal(options[0].task_id, committed.task_id); // ?task=travelplanner opens it
  assert.equal(options[0].hidden, undefined);
  assert.equal(options[0].unavailable, undefined);
  assert.equal(
    options.find((t) => t.task_id === "travelplanner-validation-row-0").hidden,
    true,
  );
  // TravelPlanner validation row 18, its request kept verbatim.
  assert.equal(trip.source.row_index, 18);
  // The budget is raised for participants and the AI; the original request is kept.
  assert.match(trip.original.query, /The new budget is \$900\.$/);
  assert.equal(trip.query, trip.original.query.replace("$900", "$1,800"));
  assert.equal(trip.original.fields.budget, 900);
  assert.equal(
    trip.trip_details.find((d) => d.label === "Budget").value,
    "$1,800",
  );
  assert.equal(trip.version, "2.1.0");
  assert.ok(trip.source.changes.some((c) => c.includes("from $900 to $1,800")));
  assert.equal(
    trip.reference_information[
      "Flight from Seattle to San Francisco on 2022-03-21"
    ].length,
    19,
  );
  assert.equal(attractions.length, 200);
  assert.deepEqual(
    attractions.slice(0, 2).map((a) => a.ID),
    ["A001", "A002"],
  );
  const reviews = Object.values(trip.attraction_reviews).flat();
  assert.equal(reviews.length, committed.attraction_data.reviews);
  assert.ok(
    reviews.every(
      (r) =>
        Object.keys(r).sort().join() === "rating,text" &&
        r.rating >= 1 &&
        r.rating <= 5,
    ),
    "only star rating and text; no reviewer names or IDs",
  );
  // The committed file holds no Google Local data; the local file matches its recorded hash.
  const committedText = JSON.stringify(committed);
  assert.ok(!committedText.includes(firstReview));
  assert.ok(!committedText.includes(attractions[0].Name));
  assert.equal(
    createHash("sha256")
      .update(readFileSync(committed.attraction_data.file))
      .digest("hex"),
    committed.attraction_data.sha256,
  );
  assert.ok(
    trip.source.secondary_sources[0].repository.includes("cliftclift/PTS"),
  );
  // Korean keeps every value and review unchanged.
  const korean = localizeTask(trip, "ko");
  assert.match(korean.query, /2022년 3월 21일부터 23일.*1,800달러/);
  assert.deepEqual(korean.reference_information, trip.reference_information);
  assert.deepEqual(korean.attraction_reviews, trip.attraction_reviews);
  assert.equal(korean.title, "샌프란시스코 여행 계획 과제");
});

test("a missing or altered local attraction file makes the task unavailable instead of serving different content", () => {
  const missing = withLocalAttractions({
    ...committed,
    kind: "travelplanner",
    attraction_data: {
      ...committed.attraction_data,
      file: "tasks/local/none.json",
    },
  });
  assert.match(
    missing.unavailable,
    /not on this server.*npm run data:realtravel/,
  );
  assert.equal(missing.task.attraction_reviews, undefined);
  const altered = withLocalAttractions({
    ...committed,
    kind: "travelplanner",
    attraction_data: { ...committed.attraction_data, sha256: "0".repeat(64) },
  });
  assert.match(altered.unavailable, /SHA-256 differs/);
});

test("the AI gets attraction details and a fingerprinted review tool, but no review text in its instructions", () => {
  assert.match(config.system_prompt, /get_attraction_reviews/);
  assert.match(config.system_prompt, /planning this trip for themselves/);
  assert.ok(config.system_prompt.includes(attractions[0].Name));
  assert.ok(config.system_prompt.includes('"ID":"A001"'));
  assert.ok(!config.system_prompt.includes(firstReview));
  assert.equal(taskContext(trip).attraction_reviews, undefined);
  assert.deepEqual(
    config.tools.map((t) => [t.type, t.name]),
    [["function", "get_attraction_reviews"]],
  );
  const old = makeConfiguration(
    env,
    "v",
    "c",
    tasks.find((t) => t.task_id === "travelplanner-validation-row-0"),
  );
  assert.equal(old.tools, undefined);
  assert.doesNotMatch(old.system_prompt, /get_attraction_reviews/);
  assert.deepEqual(
    providerPayload(config, [{ role: "user", content: "hi" }]).tools,
    config.tools,
  );
  // About 30k tokens of instructions, far below sending every review.
  assert.ok(config.system_prompt.length < 200_000, config.system_prompt.length);
});

test("review lookup returns only this task's reviews, flags unknown IDs and caps the number of places", () => {
  const ok = lookUpReviews(
    trip,
    JSON.stringify({ attraction_ids: ["a001", "A999"] }),
  );
  assert.equal(ok.output.results[0].attraction_id, "A001");
  assert.equal(ok.output.results[0].name, attractions[0].Name);
  assert.deepEqual(ok.output.results[0].reviews, trip.attraction_reviews.A001);
  assert.deepEqual(ok.output.unknown_ids, ["A999"]);
  assert.deepEqual(ok.summary.found, [
    {
      attraction_id: "A001",
      name: attractions[0].Name,
      reviews: trip.attraction_reviews.A001.length,
    },
  ]);
  const many = Array.from(
    { length: 12 },
    (_, i) => `A${String(i + 1).padStart(3, "0")}`,
  );
  const capped = lookUpReviews(trip, JSON.stringify({ attraction_ids: many }));
  assert.equal(capped.output.results.length, MAX_REVIEW_IDS);
  assert.deepEqual(capped.output.not_returned_ids, ["A011", "A012"]);
  assert.match(lookUpReviews(trip, "not json").output.error, /attraction_ids/);
  assert.match(
    lookUpReviews(trip, JSON.stringify({ attraction_ids: "A001" })).output
      .error,
    /array/,
  );
});

const sse = (events) =>
  new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), {
    headers: { "Content-Type": "text/event-stream" },
  });
const callItem = (n, ids) => ({
  type: "function_call",
  id: `fc_${n}`,
  call_id: `call_${n}`,
  name: "get_attraction_reviews",
  arguments: JSON.stringify({ attraction_ids: ids }),
});
async function chat(upstream, content) {
  let handler;
  pilotPlugin(env, "v", "c", upstream).configureServer({
    middlewares: { use: (fn) => (handler = fn) },
  });
  const request = {
    method: "POST",
    url: "/api/chat",
    headers: { host: "localhost" },
    socket: {},
    setEncoding() {},
    async *[Symbol.asyncIterator]() {
      yield JSON.stringify({
        session_id: `s-${Math.random()}`,
        request_id: "r",
        config_id: config.config_id,
        messages: [{ role: "user", content }],
      });
    },
  };
  const response = new EventEmitter();
  Object.assign(response, {
    destroyed: false,
    status: 0,
    chunks: [],
    writeHead(status) {
      response.status = status;
    },
    flushHeaders() {},
    write: (text) => response.chunks.push(text),
    end: (text) => text && response.chunks.push(text),
  });
  await handler(request, response, () => {
    throw new Error("fallthrough");
  });
  return response.chunks
    .join("")
    .split("\n\n")
    .filter(Boolean)
    .map((frame) => JSON.parse(frame.replace(/^data: /, "")));
}

test("a review lookup runs on the server and the same reply continues with the returned reviews", async () => {
  const bodies = [];
  const events = await chat(async (_, options) => {
    const body = JSON.parse(options.body);
    bodies.push(body);
    if (bodies.length === 1)
      return sse([
        { type: "response.created", response: { id: "r1", model: "m" } },
        { type: "response.output_text.delta", delta: "Let me check. " },
        {
          type: "response.output_item.added",
          item: { ...callItem(1, []), arguments: "" },
        },
        { type: "response.output_item.done", item: callItem(1, ["A001"]) },
        {
          type: "response.completed",
          response: { id: "r1", usage: { output_tokens: 3 } },
        },
      ]);
    return sse([
      { type: "response.created", response: { id: "r2", model: "m" } },
      { type: "response.output_text.delta", delta: "People liked it." },
      {
        type: "response.completed",
        response: { id: "r2", usage: { output_tokens: 4 } },
      },
    ]);
  }, "Is A001 worth it?");
  assert.equal(bodies.length, 2);
  // The second request carries the call and the server's output; nothing else is added.
  const [, call, output] = bodies[1].input;
  assert.deepEqual(bodies[1].input[0], {
    role: "user",
    content: "Is A001 worth it?",
  });
  assert.deepEqual(call, {
    type: "function_call",
    call_id: "call_1",
    name: "get_attraction_reviews",
    arguments: JSON.stringify({ attraction_ids: ["A001"] }),
  });
  assert.equal(output.type, "function_call_output");
  assert.equal(output.call_id, "call_1");
  assert.deepEqual(
    JSON.parse(output.output).results[0].reviews,
    trip.attraction_reviews.A001,
  );
  assert.equal(bodies[1].instructions, config.system_prompt);
  assert.equal(bodies[1].tool_choice, undefined);
  assert.deepEqual(
    events.map((e) => [e.type, e.phase ?? null]),
    [
      ["created", null],
      ["delta", null],
      ["tool_call", "started"],
      ["tool_call", "done"],
      ["created", null],
      ["delta", null],
      ["completed", null],
    ],
  );
  const done = events.find((e) => e.type === "tool_call" && e.phase === "done");
  assert.deepEqual(done.result.attraction_ids, ["A001"]);
  assert.equal(done.result.review_count, trip.attraction_reviews.A001.length);
  // The client log keeps the review text out; it records IDs and counts.
  assert.ok(!JSON.stringify(events).includes(firstReview));
  assert.equal(events.at(-1).tool_round_usage.length, 2);
});

test("lookups stop after the round limit and the model must then answer in text", async () => {
  const bodies = [];
  const events = await chat(async (_, options) => {
    const body = JSON.parse(options.body);
    bodies.push(body);
    if (body.tool_choice === "none")
      return sse([
        { type: "response.output_text.delta", delta: "Final answer." },
        { type: "response.completed", response: { id: "last" } },
      ]);
    return sse([
      {
        type: "response.output_item.done",
        item: callItem(bodies.length, ["A002"]),
      },
      { type: "response.completed", response: { id: `r${bodies.length}` } },
    ]);
  }, "keep looking");
  assert.equal(bodies.length, MAX_TOOL_ROUNDS + 1);
  assert.equal(bodies.at(-1).tool_choice, "none");
  assert.equal(
    events.filter((e) => e.type === "tool_call").length,
    MAX_TOOL_ROUNDS,
  );
  assert.equal(events.at(-1).type, "completed");
});

test("a failed request after a lookup ends the reply as failed and keeps what was streamed", async () => {
  let n = 0;
  const events = await chat(async () => {
    n++;
    return n === 1
      ? sse([
          { type: "response.output_text.delta", delta: "Checking. " },
          { type: "response.output_item.done", item: callItem(1, ["A003"]) },
          { type: "response.completed", response: { id: "r1" } },
        ])
      : new Response("busy", { status: 503 });
  }, "check A003");
  assert.deepEqual(
    events.map((e) => e.type),
    ["delta", "tool_call", "failed"],
  );
  assert.match(events.at(-1).error, /HTTP 503 after a review lookup/);
});

test("messages.json lists each review lookup with its timing and result summary", () => {
  const base = { session_id: "s", payload: {} };
  const ids = { request_id: "q", message_id: "ai" };
  const events = [
    {
      ...base,
      sequence: 1,
      t_ms: 1,
      type: "prompt_sent",
      payload: { message_id: "u", request_id: "q", text: "hi" },
    },
    { ...base, sequence: 2, t_ms: 2, type: "ai_request_started", payload: ids },
    {
      ...base,
      sequence: 3,
      t_ms: 3,
      type: "ai_tool_call",
      payload: {
        ...ids,
        phase: "started",
        call_id: "c1",
        name: "get_attraction_reviews",
      },
    },
    {
      ...base,
      sequence: 4,
      t_ms: 4,
      type: "ai_tool_call",
      payload: {
        ...ids,
        phase: "done",
        call_id: "c1",
        name: "get_attraction_reviews",
        arguments: '{"attraction_ids":["A001"]}',
        result: {
          attraction_ids: ["A001"],
          found: [{ attraction_id: "A001", name: "X", reviews: 10 }],
          unknown_ids: [],
          review_count: 10,
        },
        error: null,
      },
    },
    { ...base, sequence: 5, t_ms: 5, type: "ai_completed", payload: ids },
  ];
  const [, ai] = messagesFromEvents(events);
  assert.deepEqual(ai.tool_calls, [
    {
      call_id: "c1",
      name: "get_attraction_reviews",
      started_t_ms: 3,
      done_t_ms: 4,
      arguments: '{"attraction_ids":["A001"]}',
      result: events[3].payload.result,
      error: null,
    },
  ]);
  assert.equal(ai.status, "completed");
});
