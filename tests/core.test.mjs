import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { unzipSync, strFromU8 } from "fflate";
import "fake-indexeddb/auto";
import { loadTsBundle } from "../scripts/loadTsBundle.mjs";
const { makeConfiguration, providerPayload, pilotPlugin } = await loadTsBundle(
  "server/pilotPlugin.ts",
  "node",
);
const { buildArchive, messagesFromEvents } = await loadTsBundle(
  "src/pilot/export.ts",
  "node",
);
const { readSse } = await loadTsBundle("src/pilot/stream.ts", "node");
const { audioTimeline } = await loadTsBundle("src/pilot/timing.ts", "node");
const { Journal, loadSnapshot, openDatabase } = await loadTsBundle(
  "src/pilot/storage.ts",
  "node",
);
const { SessionEngine, DRAFT_REMOVAL_CHARS } = await loadTsBundle(
  "src/pilot/engine.ts",
  "node",
);
const task = JSON.parse(
  readFileSync("tasks/blocksworld-instance-2.json", "utf8"),
);
const config = makeConfiguration(
  { OPENAI_API_KEY: "test-secret", OPENAI_MODEL: "pinned-test-model" },
  "test-version",
  "test-commit",
  { ...task, kind: "blocksworld" },
);
const travelTask = JSON.parse(
  readFileSync("tasks/travelplanner-validation-row-0.json", "utf8"),
);
const travelConfig = makeConfiguration(
  { OPENAI_API_KEY: "test-secret", OPENAI_MODEL: "pinned-test-model" },
  "test-version",
  "test-commit",
  travelTask,
);
const encode = (text) => new TextEncoder().encode(text);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
after(async () => {
  (await openDatabase()).close();
});

test("task is the actual target instance, with separate example/reference solution excluded", () => {
  assert.equal(task.source.instance_id, 2);
  assert.equal(task.source.commit, "9bd247838ec314f048f6a37a147201e74d64572d");
  assert.deepEqual(task.source.excluded_example_instance_ids, [1]);
  assert.equal(
    task.original.goal_state,
    "the orange block is on top of the red block",
  );
  assert.match(
    task.original.initial_state,
    /red block is on top of the blue block/,
  );
  assert.deepEqual(task.initial_stacks, [
    ["blue", "red"],
    ["orange", "yellow"],
  ]);
  assert.ok(!Object.hasOwn(task, "ground_truth_plan"));
  assert.doesNotMatch(
    JSON.stringify(task),
    /\[PLAN\]|\[STATEMENT\]|orange block is on top of the blue block/,
  );
});
test("TravelPlanner uses a pinned official query and the complete supplied travel packet without answers", () => {
  assert.equal(travelTask.kind, "travelplanner");
  assert.equal(travelTask.source.dataset, "osunlp/TravelPlanner");
  assert.equal(
    travelTask.source.commit,
    "8736504ecfc31b7f8b7e40122873c337e83fff7c",
  );
  assert.equal(travelTask.source.split, "validation");
  assert.equal(travelTask.source.row_index, 0);
  assert.equal(travelTask.source.license, "CC-BY-4.0");
  assert.equal(
    travelTask.query,
    "Please create a travel plan for me where I'll be departing from Washington and heading to Myrtle Beach for a 3-day trip from March 13th to March 15th, 2022. Can you help me keep this journey within a budget of $1,400?",
  );
  assert.equal(travelTask.original.query, travelTask.query);
  assert.equal(Object.keys(travelTask.reference_information).length, 9);
  assert.equal(
    travelTask.reference_information["Attractions in Myrtle Beach"].length,
    20,
  );
  assert.equal(
    travelTask.reference_information["Restaurants in Myrtle Beach"].length,
    28,
  );
  assert.equal(
    travelTask.reference_information["Accommodations in Myrtle Beach"].length,
    19,
  );
  assert.equal(
    travelTask.reference_information[
      "Flight from Washington to Myrtle Beach on 2022-03-13"
    ][0]["Flight Number"],
    "F3792603",
  );
  const check = (value) => {
    if (value && typeof value === "object")
      for (const [key, child] of Object.entries(value)) {
        assert.ok(
          ![
            "annotated_plan",
            "ground_truth_plan",
            "reference_plan",
            "solution",
            "answer",
          ].includes(key.toLowerCase()),
          key,
        );
        check(child);
      }
  };
  check(travelTask);
});
test("task-specific model context is complete, has distinct fingerprints, and excludes other tasks and researcher fields", () => {
  assert.notEqual(config.config_id, travelConfig.config_id);
  assert.equal(config.model, travelConfig.model);
  assert.deepEqual(config.generation, travelConfig.generation);
  const payload = providerPayload(travelConfig, [
    { role: "user", content: "Help with my itinerary" },
  ]);
  const context = JSON.parse(payload.instructions.split("\n\n").at(-1));
  assert.equal(context.kind, "travelplanner");
  assert.equal(context.query, travelTask.query);
  assert.deepEqual(
    context.reference_information,
    travelTask.reference_information,
  );
  // The same planning rules reach the AI; cost rules follow the official evaluation script.
  assert.deepEqual(context.planning_rules, travelTask.planning_rules);
  const rules = JSON.stringify(travelTask.planning_rules);
  assert.match(rules, /closed benchmark scenario/);
  assert.match(rules, /per night; count it once for each night/);
  assert.match(rules, /Attractions and travel within the city have no cost/);
  assert.equal(travelTask.version, "1.1.0");
  assert.ok(
    travelTask.source.changes.some((c) =>
      c.includes("ed379c497eb8e4d12a3fc988f6f1efb84982499f"),
    ),
  );
  assert.doesNotMatch(
    payload.instructions,
    /red block|initial_stacks|reference_file_sha256/,
  );
  assert.doesNotMatch(config.system_prompt, /Myrtle Beach|Flight Number/);
  const withPrivateFields = makeConfiguration({}, "test", "test", {
    ...travelTask,
    reference_plan: "DO_NOT_FORWARD",
    original: { ...travelTask.original, answer: "DO_NOT_FORWARD" },
  });
  assert.doesNotMatch(withPrivateFields.system_prompt, /DO_NOT_FORWARD/);
});
test("LiveIdeaBench keyword tasks fix one keyword each, keep the benchmark prompt out of model context, and retire Blocksworld from the menu", async () => {
  const { tasks, taskCatalog, defaultTask } = await loadTsBundle(
    "tasks/registry.ts",
    "node",
  );
  const source = JSON.parse(
    readFileSync("tasks/liveideabench-kixlab.json", "utf8"),
  );
  const ideas = tasks.filter((t) => t.kind === "liveidea");
  assert.equal(ideas.length, source.keywords.length);
  assert.deepEqual(
    ideas.map((t) => t.keyword),
    source.keywords.map((k) => k.keyword),
  );
  assert.equal(new Set(tasks.map((t) => t.task_id)).size, tasks.length);
  assert.equal(defaultTask.kind, "liveidea");
  for (const t of ideas) {
    assert.equal(t.source.instance_id, t.keyword);
    assert.match(t.original.idea_prompt, /\{\{keywords\}\}/);
    assert.deepEqual(t.word_limit, { target: 100, max: 200 });
  }
  const env = { OPENAI_API_KEY: "test-secret", OPENAI_MODEL: "pinned" };
  const [first, second] = ideas.map((t) => makeConfiguration(env, "v", "c", t));
  assert.notEqual(first.config_id, second.config_id);
  const context = JSON.parse(
    providerPayload(first, [{ role: "user", content: "hi" }])
      .instructions.split("\n\n")
      .at(-1),
  );
  assert.equal(context.kind, "liveidea");
  assert.equal(context.keyword, ideas[0].keyword);
  assert.deepEqual(Object.keys(context).sort(), [
    "criteria",
    "description",
    "final_instruction",
    "keyword",
    "kind",
    "participant_instruction",
    "task_id",
    "word_limit",
  ]);
  assert.doesNotMatch(
    first.system_prompt,
    /reward|review panel|file_sha256|attribution|planning task/,
  );
  assert.match(first.system_prompt, /research idea task/);
  // Web search is fixed into the idea task's configuration and never offered to planning tasks.
  assert.deepEqual(first.tools, [{ type: "web_search" }]);
  assert.deepEqual(
    providerPayload(first, [{ role: "user", content: "hi" }]).tools,
    [{ type: "web_search" }],
  );
  for (const planning of [config, travelConfig]) {
    assert.equal(planning.tools, undefined);
    assert.equal(
      "tools" in providerPayload(planning, [{ role: "user", content: "hi" }]),
      false,
    );
  }
  // Earlier tasks keep their exact model instructions.
  assert.match(
    config.system_prompt,
    /^You are collaborating with a participant on the planning task provided below\. .* No reference solution is supplied\.\n\n/,
  );
  const listed = taskCatalog.tasks.filter((t) => !t.hidden);
  assert.deepEqual(
    [...new Set(listed.map((t) => t.kind))],
    ["liveidea", "travelplanner"],
  );
  assert.ok(
    taskCatalog.tasks.some((t) => t.kind === "blocksworld" && t.hidden),
  );
  assert.ok(
    taskCatalog.tasks
      .filter((t) => t.kind === "liveidea")
      .every((t) => t.keyword),
  );
  assert.doesNotMatch(JSON.stringify(taskCatalog), /idea_prompt|reward/);
});
test("configuration is stable, fingerprints all experimental settings, and contains no API key", () => {
  assert.equal(
    config.config_id,
    makeConfiguration(
      { OPENAI_API_KEY: "different", OPENAI_MODEL: "pinned-test-model" },
      "test-version",
      "test-commit",
      config.task,
    ).config_id,
  );
  assert.notEqual(
    config.config_id,
    makeConfiguration({ OPENAI_MODEL: "other" }, "test-version", "test-commit")
      .config_id,
  );
  assert.notEqual(
    config.config_id,
    makeConfiguration(
      { OPENAI_MODEL: "pinned-test-model", OPENAI_TEMPERATURE: "0.3" },
      "test-version",
      "test-commit",
    ).config_id,
  );
  assert.doesNotMatch(JSON.stringify(config), /test-secret/);
  assert.throws(() => makeConfiguration({ OPENAI_TEMPERATURE: "NaN" }, "", ""));
});
const bedrockEnv = {
  OPENAI_BASE_URL: "https://bedrock-mantle.us-east-1.api.aws/openai/v1/",
  OPENAI_PROJECT: "proj_test",
  OPENAI_MODEL: "openai.gpt-6.1-sol",
  OPENAI_API_KEY: "bedrock-test-token",
};
test("Bedrock endpoint, project and model are snapshotted and fingerprinted without credentials", () => {
  const bedrock = makeConfiguration(bedrockEnv, "test", "test");
  assert.equal(bedrock.provider, "bedrock-responses");
  assert.equal(bedrock.api_base_url, bedrockEnv.OPENAI_BASE_URL.slice(0, -1));
  assert.equal(bedrock.project, "proj_test");
  assert.equal(bedrock.model, "openai.gpt-6.1-sol");
  assert.equal(bedrock.api_ready, true);
  assert.doesNotMatch(JSON.stringify(bedrock), /bedrock-test-token/);
  for (const change of [
    { OPENAI_BASE_URL: "https://bedrock-mantle.us-west-2.api.aws/openai/v1" },
    { OPENAI_PROJECT: "proj_other" },
    { OPENAI_MODEL: "different-model" },
  ])
    assert.notEqual(
      bedrock.config_id,
      makeConfiguration({ ...bedrockEnv, ...change }, "test", "test").config_id,
    );
  assert.equal(
    bedrock.config_id,
    makeConfiguration(
      { ...bedrockEnv, OPENAI_API_KEY: "another-bedrock-token" },
      "test",
      "test",
    ).config_id,
  );
  assert.equal(
    makeConfiguration(
      { ...bedrockEnv, OPENAI_API_KEY: "sk-old-openai-key" },
      "test",
      "test",
    ).api_ready,
    false,
  );
  assert.equal(
    makeConfiguration({ OPENAI_API_KEY: "ABSK-test" }, "test", "test")
      .api_ready,
    false,
  );
  for (const url of [
    "http://bedrock-mantle.us-east-1.api.aws/openai/v1",
    "https://bedrock-mantle.us-east-1.api.aws.evil.example/openai/v1",
    "https://user:password@bedrock-mantle.us-east-1.api.aws/openai/v1",
    "https://bedrock-mantle.us-east-1.api.aws/openai/v1?token=secret",
  ])
    assert.throws(() =>
      makeConfiguration(
        { ...bedrockEnv, OPENAI_BASE_URL: url },
        "test",
        "test",
      ),
    );
});
test("Bedrock middleware sends the configured project and bearer key to its Responses endpoint and relays streaming events", async () => {
  const invoke = async (env, upstream) => {
    let handler;
    const plugin = pilotPlugin(env, "test", "test", upstream);
    plugin.configureServer({
      middlewares: {
        use(fn) {
          handler = fn;
        },
      },
    });
    const canonical = makeConfiguration(env, "test", "test");
    const request = {
      method: "POST",
      url: "/api/chat",
      headers: { host: "localhost" },
      socket: {},
      setEncoding() {},
      async *[Symbol.asyncIterator]() {
        yield JSON.stringify({
          session_id: "bedrock-test",
          request_id: "request-1",
          config_id: canonical.config_id,
          messages: [{ role: "user", content: "Hello" }],
        });
      },
    };
    const response = new EventEmitter();
    response.destroyed = false;
    response.status = 0;
    response.chunks = [];
    response.writeHead = (status) => {
      response.status = status;
    };
    response.flushHeaders = () => {};
    response.write = (text) => response.chunks.push(text);
    response.end = (text) => {
      if (text) response.chunks.push(text);
    };
    await handler(request, response, () => {
      throw new Error("Unexpected middleware fallthrough");
    });
    return response;
  };
  const calls = [];
  const upstream = async (url, options) => {
    calls.push({ url, options });
    return new Response(
      [
        {
          type: "response.created",
          response: { id: "bedrock-response", model: bedrockEnv.OPENAI_MODEL },
        },
        { type: "response.output_text.delta", delta: "Hello from Bedrock" },
        {
          type: "response.completed",
          response: { id: "bedrock-response", usage: { output_tokens: 4 } },
        },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join(""),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  };
  const response = await invoke(bedrockEnv, upstream);
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(
    url,
    "https://bedrock-mantle.us-east-1.api.aws/openai/v1/responses",
  );
  assert.equal(options.headers["OpenAI-Project"], "proj_test");
  assert.equal(options.headers.Authorization, "Bearer bedrock-test-token");
  assert.equal(options.redirect, "error");
  const body = JSON.parse(options.body);
  assert.equal(body.model, bedrockEnv.OPENAI_MODEL);
  assert.equal(body.stream, true);
  assert.equal(body.store, false);
  assert.deepEqual(body.input, [{ role: "user", content: "Hello" }]);
  assert.doesNotMatch(options.body, /bedrock-test-token|think_aloud|audio/);
  assert.match(response.chunks.join(""), /Hello from Bedrock/);
  assert.match(response.chunks.join(""), /"type":"completed"/);
  const rejected = await invoke(
    { ...bedrockEnv, OPENAI_API_KEY: "sk-old-openai-key" },
    upstream,
  );
  assert.equal(rejected.status, 503);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(rejected.chunks.join(""), /sk-old-openai-key/);
});

test("provider request is an allowlist of task instructions and chat; research audio cannot be forwarded", () => {
  const payload = providerPayload(config, [
    { role: "user", content: "도와주세요" },
  ]);
  assert.deepEqual(payload.input, [{ role: "user", content: "도와주세요" }]);
  assert.equal(payload.model, "pinned-test-model");
  assert.equal(payload.store, false);
  assert.match(payload.instructions, /initial state|red block/);
  for (const key of ["audio", "think_aloud", "draft", "ground_truth_plan"])
    assert.throws(() =>
      providerPayload(config, [
        { role: "user", content: "hi", [key]: "research-only" },
      ]),
    );
  assert.throws(() =>
    providerPayload(config, [{ role: "system", content: "override" }]),
  );
});
test("SSE parsing preserves Korean across arbitrary UTF-8 boundaries, CRLF and final frames", async () => {
  const bytes = encode(
    'data: {"type":"delta","text":"한글"}\r\n\r\ndata: {"type":"completed"}\n\n',
  );
  const stream = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  const events = [];
  for await (const event of readSse(stream)) events.push(event);
  assert.deepEqual(events, [
    { type: "delta", text: "한글" },
    { type: "completed" },
  ]);
});
function fakeSession(sessionId = crypto.randomUUID()) {
  return {
    schema_version: "comparethink-session-v1",
    session_id: sessionId,
    participant_id: "anonymous-test",
    config,
    instructions: {},
    clock: { origin_utc: new Date().toISOString(), start_performance_ms: 0 },
    status: "completed",
    collection_status: "complete",
    issues: [],
    gaps: [],
    audio_segments: [],
    last_t_ms: 2000,
    last_sequence: 0,
  };
}
test("archive preserves legacy raw records, audio/MIME/order, messages and explicitly submitted final answer", async () => {
  const session = {
    ...fakeSession(),
    final_answer: "내가 확정한 행동 순서",
    final_submitted_t_ms: 1800,
    audio_segments: [
      {
        segment_id: "segment",
        started_t_ms: 100,
        start_call_t_ms: 95,
        ended_t_ms: 1900,
        mime_type: "audio/webm;codecs=opus",
        track_settings: {},
      },
    ],
  };
  const events = [
    ["draft_changed", { text: "초안", field: "prompt" }, 200],
    ["draft_changed", { text: "수정된 초안", field: "prompt" }, 400],
    [
      "prompt_sent",
      { message_id: "u", request_id: "r", text: "최종 프롬프트" },
      500,
    ],
    ["ai_request_started", { message_id: "a", request_id: "r" }, 501],
    [
      "ai_text_received",
      { message_id: "a", request_id: "r", text: "부분 응답" },
      600,
    ],
    ["ai_interrupted", { message_id: "a", request_id: "r" }, 700],
    ["final_submitted", { text: session.final_answer }, 1800],
  ].map(([type, payload, t_ms], sequence) => ({
    event_id: crypto.randomUUID(),
    session_id: session.session_id,
    sequence: sequence + 1,
    type,
    payload,
    t_ms,
  }));
  const audio = [1, 0].map((index) => ({
    chunk_id: String(index),
    session_id: session.session_id,
    segment_id: "segment",
    index,
    received_t_ms: 1000 + index,
    recorder_timecode_ms: index * 1000,
    size: 2,
    mime_type: "audio/webm;codecs=opus",
    blob: new Blob([Uint8Array.of(index, index + 10)]),
  }));
  const files = unzipSync(await buildArchive({ session, events, audio }));
  assert.equal(strFromU8(files["final_answer.txt"]), session.final_answer);
  assert.match(strFromU8(files["events.jsonl"]), /수정된 초안/);
  assert.deepEqual([...files["audio/segment-001.webm"]], [0, 10, 1, 11]);
  assert.equal(
    JSON.parse(strFromU8(files["messages.json"]))[1].content,
    "부분 응답",
  );
  assert.equal(
    JSON.parse(strFromU8(files["messages.json"]))[1].status,
    "interrupted",
  );
  const manifest = JSON.parse(strFromU8(files["audio/manifest.json"]));
  assert.equal(manifest.segments[0].mime_type, "audio/webm;codecs=opus");
  assert.equal(manifest.segments[0].start_call_t_ms, 95);
  assert.equal(manifest.segments[0].chunks[0].index, 0);
  const unfinished = unzipSync(
    await buildArchive(
      { session: { ...session, status: "active" }, events, audio },
      1,
    ),
  );
  const meta = JSON.parse(strFromU8(unfinished["session.json"]));
  assert.equal(meta.status, "interrupted");
  assert.equal(meta.collection_status, "incomplete");
  assert.equal(meta.export.pending_writes, 1);
});
test("audio timeline maps each request to its own recording segment and exposes gaps, missing bytes and uncertain endings", async () => {
  const session = {
    ...fakeSession(),
    last_t_ms: 5000,
    gaps: [
      { kind: "audio", start_t_ms: 1000, end_t_ms: 2000 },
      { kind: "audio_mute", start_t_ms: 2200, end_t_ms: 2300 },
      { kind: "collector_suspension", start_t_ms: 2400, end_t_ms: 2500 },
    ],
    audio_segments: [
      {
        segment_id: "s1",
        started_t_ms: 100,
        ended_t_ms: 1000,
        mime_type: "audio/webm",
      },
      {
        segment_id: "s2",
        started_t_ms: 2000,
        ended_t_ms: 3000,
        mime_type: "audio/mp4",
      },
      {
        segment_id: "empty",
        started_t_ms: 3100,
        ended_t_ms: 3200,
        mime_type: "audio/ogg",
      },
      { segment_id: "unfinished", started_t_ms: 4000, mime_type: "audio/webm" },
    ],
  };
  const events = [
    ["prompt_sent", 500, "r1"],
    ["ai_failed", 1500, "r1"],
    ["prompt_sent", 2100, "r2"],
    ["ai_first_text_received", 2250, "r2"],
    ["ai_first_display", 2450, "r2"],
    ["ai_completed", 2600, "r2"],
    ["prompt_sent", 3150, "r3"],
    ["ai_failed", 3500, "r3"],
    ["prompt_sent", 4100, "r4"],
  ].map(([type, t_ms, request_id], index) => ({
    event_id: `e${index}`,
    session_id: session.session_id,
    sequence: index + 1,
    type,
    t_ms,
    payload: { request_id },
  }));
  const audio = ["s1", "s2", "unfinished"].map((segment_id) => ({
    segment_id,
    size: 3,
  }));
  const markers = audioTimeline({ session, events, audio });
  assert.deepEqual(
    markers.map((m) => m.mapping_status),
    [
      "mapped",
      "gap",
      "mapped",
      "gap",
      "uncertain",
      "mapped",
      "unavailable",
      "outside_recording",
      "uncertain",
    ],
  );
  assert.equal(markers[0].audio_position_seconds, 0.4);
  assert.equal(markers[2].audio_position_seconds, 0.1);
  assert.equal(markers[2].audio_file, "audio/segment-002.mp4");
  assert.equal(markers[2].turn_index, 2);
  for (const index of [1, 3, 6, 7]) {
    assert.equal(markers[index].audio_position_seconds, null);
    assert.equal(markers[index].audio_file, null);
  }
});
test("IndexedDB writes incrementally; transient failure queues original records and retry never overwrites them", async () => {
  const session = fakeSession();
  let failures = 0;
  const journal = new Journal(
    () => {},
    () => failures++,
  );
  const first = {
    event_id: "first",
    session_id: session.session_id,
    sequence: 1,
    t_ms: 1,
    type: "first",
    payload: { text: "original" },
  };
  journal.enqueue({ session, create: true });
  journal.enqueue({ session, event: first });
  assert.equal(await journal.flush(), true);
  assert.equal(
    (await loadSnapshot(session.session_id)).events[0].payload.text,
    "original",
  );
  const db = await openDatabase();
  const transaction = db.transaction;
  db.transaction = () => {
    throw new Error("simulated quota error");
  };
  const second = {
    ...first,
    event_id: "second",
    sequence: 2,
    t_ms: 2,
    payload: { text: "later" },
  };
  journal.enqueue({ session, event: second });
  await journal.flush();
  assert.equal(failures, 1);
  assert.equal(journal.pending.length, 1);
  db.transaction = transaction;
  assert.equal(await journal.retry(), true);
  const saved = await loadSnapshot(session.session_id);
  assert.deepEqual(
    saved.events.map((e) => e.payload.text),
    ["original", "later"],
  );
});

class FakeRecorder extends EventTarget {
  static all = [];
  static isTypeSupported() {
    return true;
  }
  state = "inactive";
  mimeType = "audio/webm;codecs=opus";
  timer;
  constructor(stream) {
    super();
    this.stream = stream;
    FakeRecorder.all.push(this);
  }
  start() {
    this.state = "recording";
    queueMicrotask(() => this.onstart?.());
    this.timer = setInterval(() => this.emitChunk(), 10);
  }
  emitChunk() {
    this.ondataavailable?.({
      data: new Blob(["synthetic-audio"], { type: this.mimeType }),
      timecode: 0,
    });
  }
  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    clearInterval(this.timer);
    this.emitChunk();
    queueMicrotask(() => this.onstop?.());
  }
}
/** Fake browser. `mic.calls` counts microphone opens; `mic.tracks` keeps every track handed out. */
function installBrowser() {
  const mic = { calls: 0, tracks: [], fail: null, delayMs: 0 };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent: "unit-test",
      language: "ko",
      onLine: true,
      mediaDevices: {
        async getUserMedia() {
          mic.calls++;
          if (mic.delayMs) await sleep(mic.delayMs);
          if (mic.fail) throw mic.fail;
          const track = {
            readyState: "live",
            muted: false,
            getSettings: () => ({}),
            stop() {
              this.readyState = "ended";
            },
          };
          mic.tracks.push(track);
          return { getTracks: () => [track], getAudioTracks: () => [track] };
        },
      },
    },
  });
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  globalThis.MediaRecorder = FakeRecorder;
  return mic;
}
const domError = (name, message) => Object.assign(new Error(message), { name });
test("a recording keeps running through drafting, waiting and a failed stream; an unexpected stop and a new recording preserve prior records", async () => {
  installBrowser();
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (_, options) => {
    captured = JSON.parse(options.body);
    return new Response(
      new ReadableStream({
        async start(controller) {
          await sleep(35);
          controller.enqueue(
            encode(
              'data: {"type":"delta","text":"received before failure"}\n\n',
            ),
          );
          await sleep(35);
          controller.enqueue(
            encode('data: {"type":"failed","error":"simulated"}\n\n'),
          );
          controller.close();
        },
      }),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  };
  const engine = new SessionEngine("anonymous-test", config, () => {});
  try {
    await engine.start();
    engine.skipThinkAloud();
    // Record while writing; the recording continues (in phase parts) through waiting and the reply.
    await engine.toggleRecording();
    await sleep(25);
    await engine.send("revised prompt");
    await sleep(10);
    const beforeStop = engine.audio.length;
    assert.ok(
      beforeStop >= 4,
      "audio is captured while drafting, waiting, and reading a partial response",
    );
    assert.equal(captured.messages[0].content, "revised prompt");
    assert.equal(engine.session.collection_policy.draft_capture, true);
    // Sending alone creates no draft events; drafts come only from typing.
    assert.ok(
      !engine.events.some((event) => /draft|composition/.test(event.type)),
    );
    const boundaries = [
      "prompt_sent",
      "ai_request_started",
      "ai_request_dispatched",
      "ai_response_headers_received",
      "ai_first_text_received",
      "ai_first_display",
      "ai_failed",
    ];
    const sequences = boundaries.map(
      (type) => engine.events.find((e) => e.type === type).sequence,
    );
    assert.deepEqual(
      [...sequences].sort((a, b) => a - b),
      sequences,
    );
    assert.equal(
      engine.messages[1].request_dispatched_t_ms,
      engine.events.find((e) => e.type === "ai_request_dispatched").t_ms,
    );
    assert.equal(
      engine.messages[1].first_received_t_ms,
      engine.events.find((e) => e.type === "ai_first_text_received").t_ms,
    );
    assert.deepEqual(Object.keys(captured).sort(), [
      "config_id",
      "messages",
      "request_id",
      "session_id",
    ]);
    assert.equal(engine.messages[1].content, "received before failure");
    assert.equal(engine.messages[1].status, "failed");
    const firstBytes = engine.audio[0].blob;
    // The recorder stops without a participant press.
    engine.recorder.stop();
    await sleep(5);
    assert.equal(engine.recording, false);
    assert.ok(engine.events.some((e) => e.type === "recording_error"));
    assert.equal(engine.recordingFailure.kind, "stopped_unexpectedly");
    assert.equal(
      engine.session.audio_segments.at(-1).stop_reason,
      "unexpected",
    );
    const before = engine.session.audio_segments.length;
    await Promise.all([engine.toggleRecording(), engine.toggleRecording()]);
    await sleep(20);
    assert.equal(engine.recordingFailure, null);
    assert.equal(engine.session.audio_segments.length, before + 1);
    assert.equal(engine.audio[0].blob, firstBytes);
    await engine.finish("participant final answer");
    assert.equal(engine.session.collection_status, "incomplete");
    assert.equal(engine.session.final_answer, "participant final answer");
    assert.ok(
      engine.events.every(
        (e, i) =>
          e.sequence === i + 1 && e.session_id === engine.session.session_id,
      ),
    );
    assert.ok(
      engine.events.every((e, i) => !i || e.t_ms >= engine.events[i - 1].t_ms),
    );
    const stored = await loadSnapshot(engine.session.session_id);
    assert.equal(stored.audio.length, engine.audio.length);
    assert.equal(stored.events.length, engine.events.length);
  } finally {
    globalThis.fetch = originalFetch;
    if (engine.session.status === "active") await engine.finish();
  }
});

/** A model reply streamed in pieces so the test can act while the response is in progress. */
function slowReply(bodies, text = "Streamed reply") {
  return async (_, options) => {
    bodies.push(options.body);
    return new Response(
      new ReadableStream({
        async start(controller) {
          await sleep(30);
          controller.enqueue(
            encode(`data: ${JSON.stringify({ type: "delta", text })}\n\n`),
          );
          await sleep(30);
          controller.enqueue(encode('data: {"type":"completed"}\n\n'));
          controller.close();
        },
      }),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  };
}

test("writing waits for a think-aloud recording or a skip before each message and the final answer; one recording keeps phase spans instead of being cut", async () => {
  const mic = installBrowser();
  const originalFetch = globalThis.fetch;
  const bodies = [];
  globalThis.fetch = slowReply(bodies);
  const { phaseAt } = await loadTsBundle("src/pilot/timing.ts", "node");
  const engine = new SessionEngine("p-segments", config, () => {});
  const opened = () =>
    engine.events
      .filter((e) => e.type === "think_aloud_gate_opened")
      .map((e) => [e.payload.gate, e.payload.turn, e.payload.by]);
  try {
    assert.equal(
      engine.session.collection_policy.think_aloud,
      "gated-phase-spans-v1",
    );
    await engine.start();
    await sleep(30);
    // Off by default: no microphone, no audio, writing locked before the first message.
    assert.equal(mic.calls, 0);
    assert.equal(engine.audio.length, 0);
    assert.equal(engine.gate, "prompt");
    assert.equal(engine.canWrite, false);
    await engine.send("too early");
    assert.ok(!engine.events.some((e) => e.type === "prompt_sent"));
    // A double click opens one microphone and one recording; Skip is unavailable meanwhile.
    await Promise.all([engine.toggleRecording(), engine.toggleRecording()]);
    assert.equal(mic.calls, 1);
    const [first] = engine.session.audio_segments;
    assert.deepEqual(
      [first.phase, first.turn, first.start_reason],
      ["before_prompt", 1, "participant"],
    );
    engine.skipThinkAloud();
    assert.equal(engine.gate, "prompt");
    await sleep(25);
    // Stopping unlocks; "before writing" lasts until the first keystroke.
    await engine.toggleRecording();
    assert.equal(engine.canWrite, true);
    assert.equal(engine.phase, "before_prompt");
    assert.equal(mic.tracks[0].readyState, "ended");
    const chunksWhenOff = engine.audio.length;
    await sleep(30);
    assert.equal(engine.audio.length, chunksWhenOff);
    // An afterthought (or an accidental stop): recording again before typing stays in the same
    // step and links to the previous recording.
    await engine.toggleRecording();
    const second = engine.session.audio_segments[1];
    assert.equal(second.phase, "before_prompt");
    assert.equal(second.follows_segment_id, first.segment_id);
    await sleep(20);
    engine.draft("prompt", "I");
    assert.equal(engine.phase, "composing");
    await sleep(20);
    // Sending and the reply never cut the recording: its phase spans follow the steps.
    await engine.send("Is the red block clear?");
    assert.equal(engine.canWrite, false);
    await sleep(20);
    assert.equal(engine.recording, true);
    assert.equal(engine.session.audio_segments.length, 2);
    assert.equal(engine.gate, "prompt");
    assert.deepEqual([engine.phase, engine.turn], ["before_prompt", 2]);
    const spans = second.phase_spans;
    assert.deepEqual(
      spans.map((s) => [s.phase, s.turn]),
      [
        ["before_prompt", 1],
        ["composing", 1],
        ["waiting", 1],
        ["responding", 1],
        ["before_prompt", 2],
      ],
    );
    assert.equal(spans[0].start_t_ms, second.started_t_ms);
    for (let i = 1; i < spans.length; i++)
      assert.equal(spans[i].start_t_ms, spans[i - 1].end_t_ms);
    // Each boundary is the exact time of its phase event.
    const phaseEvents = engine.events.filter(
      (e) =>
        e.type === "think_aloud_phase" &&
        e.payload.recording_segment_id === second.segment_id,
    );
    assert.deepEqual(
      phaseEvents.map((e) => e.t_ms),
      spans.slice(1).map((s) => s.start_t_ms),
    );
    const firstText = engine.events.find(
      (e) => e.type === "ai_first_text_received",
    );
    assert.equal(phaseAt(second, firstText.t_ms + 1).phase, "responding");
    assert.equal(phaseAt(second, spans[2].start_t_ms + 1).phase, "waiting");
    assert.equal(mic.calls, 2);
    // Stop to unlock message 2, send it, then skip before message 3.
    await engine.toggleRecording();
    assert.equal(spans.at(-1).end_t_ms, second.ended_t_ms);
    assert.equal(engine.canWrite, true);
    await engine.send("Second question");
    await sleep(80);
    assert.equal(engine.gate, "prompt");
    engine.skipThinkAloud();
    assert.equal(engine.canWrite, true);
    // The final answer has its own gate; chat writing is closed while it is open.
    engine.finalPanel(true);
    assert.equal(engine.gate, "final");
    assert.equal(engine.phase, "before_final");
    assert.equal(engine.canWrite, false);
    assert.equal(engine.canWriteFinal, false);
    await engine.toggleRecording();
    await sleep(20);
    await engine.toggleRecording();
    assert.equal(engine.canWriteFinal, true);
    engine.draft("final_answer", "My plan");
    assert.equal(engine.phase, "final_writing");
    await engine.toggleRecording();
    await sleep(20);
    await engine.finish("My plan: unstack red, stack orange.");
    const segments = engine.session.audio_segments;
    assert.deepEqual(
      segments.map((s) => [s.phase, s.stop_reason]),
      [
        ["before_prompt", "participant_stop"],
        ["before_prompt", "participant_stop"],
        ["before_final", "participant_stop"],
        ["final_writing", "session_end"],
      ],
    );
    assert.deepEqual(opened(), [
      ["prompt", 1, "recording"],
      ["prompt", 2, "recording"],
      ["prompt", 3, "skip"],
      ["final", 3, "recording"],
    ]);
    assert.equal(engine.session.collection_status, "complete");
    assert.deepEqual(engine.session.issues, []);
    assert.ok(mic.tracks.every((t) => t.readyState === "ended"));
    for (const segment of segments) {
      const indexes = engine.audio
        .filter((c) => c.segment_id === segment.segment_id)
        .map((c) => c.index);
      assert.ok(indexes.length >= 1);
      assert.deepEqual(
        indexes,
        indexes.map((_, i) => i),
      );
    }
    // Local storage and export keep one file per recording with its phase spans.
    const stored = await loadSnapshot(engine.session.session_id);
    const files = unzipSync(await buildArchive(stored));
    const manifest = JSON.parse(strFromU8(files["audio/manifest.json"]));
    assert.equal(manifest.segments.length, 4);
    assert.deepEqual(manifest.segments[1].phase_spans, spans);
    const markers = audioTimeline(stored);
    assert.equal(
      markers.find((m) => m.type === "prompt_sent").segment_id,
      second.segment_id,
    );
    assert.equal(bodies.length, 2);
    assert.doesNotMatch(bodies.join(""), /audio|segment/);
  } finally {
    globalThis.fetch = originalFetch;
    if (engine.session.status === "active") await engine.finish();
  }
});

test("denied permission, a missing device, a stopped microphone, a storage failure and session end are shown and never reported as saved", async () => {
  const mic = installBrowser();
  const transaction = IDBDatabase.prototype.transaction;
  const engine = new SessionEngine("p-failures", config, () => {});
  try {
    await engine.start();
    // Permission denied: visible, logged, nothing recorded, a later press can retry.
    mic.fail = domError("NotAllowedError", "Permission denied");
    await engine.toggleRecording();
    assert.equal(engine.recording, false);
    assert.equal(engine.recordingFailure.kind, "permission_denied");
    assert.equal(engine.session.audio_segments.length, 0);
    assert.equal(engine.segmentStatus, null);
    const denied = engine.events.findLast((e) => e.type === "recording_error");
    assert.equal(denied.payload.error_kind, "permission_denied");
    assert.equal(denied.payload.phase, "start");
    mic.fail = domError("NotFoundError", "Requested device not found");
    await engine.toggleRecording();
    assert.equal(engine.recordingFailure.kind, "no_device");
    mic.fail = null;
    await engine.toggleRecording();
    assert.equal(engine.recording, true);
    assert.equal(engine.recordingFailure, null);
    // The microphone ends during a recording.
    await sleep(25);
    mic.tracks[0].onended();
    await sleep(10);
    assert.equal(engine.recording, false);
    assert.equal(engine.recordingFailure.kind, "stopped_unexpectedly");
    assert.equal(engine.session.audio_segments[0].stop_reason, "track_ended");
    await sleep(10);
    assert.equal(engine.segmentStatus.status, "saved");
    // Storage fails while recording: the stop press reports "not saved", never "saved".
    await engine.toggleRecording();
    await sleep(15);
    // The engine bundle holds its own connection, so fail every connection.
    IDBDatabase.prototype.transaction = () => {
      throw new Error("simulated quota error");
    };
    await sleep(25);
    await engine.toggleRecording();
    const failedSegment = engine.session.audio_segments[1];
    assert.equal(engine.segmentStatus.segment_id, failedSegment.segment_id);
    assert.equal(engine.segmentStatus.status, "failed");
    assert.ok(
      !engine.events.some(
        (e) =>
          e.type === "recording_segment_saved" &&
          e.payload.segment_id === failedSegment.segment_id,
      ),
    );
    // A new recording is refused while storage is failing.
    await engine.toggleRecording();
    assert.equal(engine.recording, false);
    assert.equal(engine.recordingFailure.kind, "storage_blocked");
    assert.equal(engine.session.audio_segments.length, 2);
    // The existing storage retry stores the kept chunks and only then reports the recording saved.
    IDBDatabase.prototype.transaction = transaction;
    await engine.retryStorage();
    assert.equal(engine.segmentStatus.status, "saved");
    const stored = await loadSnapshot(engine.session.session_id);
    assert.equal(
      stored.audio.filter((c) => c.segment_id === failedSegment.segment_id)
        .length,
      engine.audio.filter((c) => c.segment_id === failedSegment.segment_id)
        .length,
    );
    // Ending the session while the microphone is still opening records nothing and leaves no open microphone.
    mic.delayMs = 40;
    void engine.toggleRecording();
    assert.equal(engine.recordingStarting, true);
    await engine.finish("answer");
    await sleep(60);
    assert.equal(engine.recording, false);
    assert.equal(engine.session.audio_segments.length, 2);
    assert.ok(mic.tracks.at(-1).readyState === "ended");
    assert.ok(mic.tracks.every((t) => t.readyState === "ended"));
    assert.ok(
      engine.events.some((e) => e.type === "recording_start_cancelled"),
    );
    assert.equal(engine.session.collection_status, "incomplete");
  } finally {
    IDBDatabase.prototype.transaction = transaction;
    if (engine.session.status === "active") await engine.finish();
  }
});

test("draft capture logs only moments (typing start, text before larger deletions, pastes, unsent text), never each keystroke or the model request", async () => {
  installBrowser();
  const originalFetch = globalThis.fetch;
  const bodies = [];
  globalThis.fetch = async (_, options) => {
    bodies.push(options.body);
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(
            encode(
              'data: {"type":"delta","text":"Narrow the **audience** to novice programmers."}\n\n',
            ),
          );
          controller.enqueue(encode('data: {"type":"completed"}\n\n'));
          controller.close();
        },
      }),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  };
  const engine = new SessionEngine("anonymous-test", config, () => {});
  const drafts = () =>
    engine.events
      .filter((e) => e.type.startsWith("draft_"))
      .map((e) => [e.type, e.payload.field, e.payload.text]);
  try {
    assert.equal(engine.session.collection_policy.version, "draft-moments-v1");
    await engine.start();
    engine.skipThinkAloud();
    engine.draft("prompt", "T");
    engine.draft("prompt", "Th");
    engine.draft("prompt", "This idea is too generic");
    engine.draft("prompt", "This idea is too generi"); // one-character fixes are not logged
    engine.draft("prompt", "This idea"); // a larger deletion keeps what was there
    engine.draft("prompt", "This idea!");
    await sleep(50);
    assert.equal(DRAFT_REMOVAL_CHARS, 5);
    assert.deepEqual(drafts(), [
      ["draft_started", "prompt", "T"],
      ["draft_snapshot", "prompt", "This idea is too generi"],
    ]);
    const started = engine.events.find((e) => e.type === "draft_started");
    assert.equal(started.payload.ai_busy, false);
    assert.equal(
      engine.events.find((e) => e.type === "draft_snapshot").payload.reason,
      "before_deletion",
    );
    engine.draft("prompt", "Focus on beginners");
    assert.deepEqual(drafts().at(-1), [
      "draft_snapshot",
      "prompt",
      "This idea!",
    ]);
    await engine.send("Focus on beginners");
    // After sending, the next keystroke starts a new draft.
    engine.draft("prompt", "W");
    assert.deepEqual(drafts().at(-1), ["draft_started", "prompt", "W"]);
    engine.paste("prompt", "Narrow the audience to novice programmers.");
    const pasted = engine.events.at(-1);
    assert.equal(pasted.type, "draft_pasted");
    assert.equal(pasted.payload.source, "ai_message");
    assert.equal(
      pasted.payload.source_message_id,
      engine.messages[1].message_id,
    );
    engine.paste("prompt", "Unrelated text from elsewhere");
    assert.equal(engine.events.at(-1).payload.source, "unknown");
    engine.finalPanel(true);
    engine.draft("final_answer", "An idea about");
    engine.draft("prompt", "Wait, one more thing");
    await engine.finish("An idea about tutoring");
    const ended = engine.events.findIndex((e) => e.type === "final_submitted");
    // The unsent message is kept as it was when the task ended.
    assert.deepEqual(
      engine.events
        .slice(0, ended)
        .filter((e) => e.type === "draft_snapshot")
        .map((e) => [e.payload.reason, e.payload.text])
        .at(-1),
      ["unsent_at_end", "Wait, one more thing"],
    );
    assert.ok(engine.events.some((e) => e.type === "final_panel_toggled"));
    assert.deepEqual(
      drafts().filter(([, field]) => field === "final_answer"),
      [["draft_started", "final_answer", "An idea about"]],
    );
    // Nothing is logged once the session has ended.
    const count = engine.events.length;
    engine.draft("prompt", "after the end");
    engine.paste("prompt", "after the end");
    assert.equal(engine.events.length, count);
    // Drafts never reach the model.
    assert.equal(bodies.length, 1);
    assert.doesNotMatch(bodies[0], /too generic|This idea!/);
  } finally {
    globalThis.fetch = originalFetch;
    if (engine.session.status === "active") await engine.finish();
  }
});

test("TravelPlanner sessions save task-specific instructions and export the chosen task and complete reference packet", async () => {
  installBrowser();
  const previousFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (_, options) => {
    captured = JSON.parse(options.body);
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(
            encode(
              'data: {"type":"delta","text":"Itinerary response"}\n\ndata: {"type":"completed"}\n\n',
            ),
          );
          c.close();
        },
      }),
    );
  };
  const engine = new SessionEngine("travel-test", travelConfig, () => {});
  try {
    await engine.start();
    engine.skipThinkAloud();
    await sleep(20);
    await engine.send("Help with the itinerary");
    assert.equal(captured.config_id, travelConfig.config_id);
    assert.deepEqual(Object.keys(captured).sort(), [
      "config_id",
      "messages",
      "request_id",
      "session_id",
    ]);
    assert.match(engine.session.instructions.task, /day-by-day itinerary/);
    assert.doesNotMatch(
      engine.session.instructions.task,
      /action sequence|initial state/,
    );
    await engine.finish("Participant's own itinerary");
    const files = unzipSync(await buildArchive(engine.snapshot));
    const saved = JSON.parse(strFromU8(files["session.json"]));
    const exportedTask = JSON.parse(strFromU8(files["task.json"]));
    assert.equal(saved.config.task.task_id, travelTask.task_id);
    assert.equal(exportedTask.source.row_index, 0);
    assert.deepEqual(
      exportedTask.reference_information,
      travelTask.reference_information,
    );
    assert.equal(saved.collection_status, "complete");
    assert.equal(
      strFromU8(files["final_answer.txt"]),
      "Participant's own itinerary",
    );
    assert.equal(
      engine.events.find((e) => e.type === "task_started").payload.task_id,
      travelTask.task_id,
    );
    assert.equal(
      (await loadSnapshot(engine.session.session_id)).session.config.task.kind,
      "travelplanner",
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (engine.session.status === "active") await engine.finish();
  }
});
