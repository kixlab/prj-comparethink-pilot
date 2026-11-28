import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTsBundle } from "../scripts/loadTsBundle.mjs";
const { tasks, taskContext } = await loadTsBundle("tasks/registry.ts", "node");
const { localizeTask } = await loadTsBundle("tasks/localization.ts", "node");
const { translate } = await loadTsBundle("src/pilot/translations.ts", "node");
const { instructionsForTask } = await loadTsBundle(
  "src/pilot/types.ts",
  "node",
);
const { makeConfiguration } = await loadTsBundle(
  "server/pilotPlugin.ts",
  "node",
);

test("Korean tasks retain benchmark identities, originals and all reference values without changing the English source", () => {
  for (const original of tasks) {
    const before = JSON.stringify(original),
      korean = localizeTask(original, "ko");
    assert.equal(korean.task_id, original.task_id);
    assert.equal(korean.language, "ko");
    assert.notEqual(korean.description, original.description);
    assert.notEqual(
      korean.participant_instruction,
      original.participant_instruction,
    );
    assert.notEqual(korean.final_instruction, original.final_instruction);
    assert.deepEqual(korean.original, original.original);
    assert.equal(korean.source.commit, original.source.commit);
    assert.equal(korean.source.file_sha256, original.source.file_sha256);
    assert.match(
      korean.source.changes.at(-1),
      /Korean presentation translation v1/,
    );
    if (original.kind === "blocksworld") {
      assert.deepEqual(korean.initial_stacks, original.initial_stacks);
      assert.deepEqual(
        korean.actions.map((a) => a.name),
        original.actions.map((a) => a.name),
      );
      assert.ok(
        korean.actions.every((a, i) => a.rule !== original.actions[i].rule),
      );
      assert.match(korean.goal_state[0], /주황.*빨강/);
    } else if (original.kind === "liveidea") {
      // The keyword, limits, criterion IDs and source prompt stay as given to the benchmark.
      assert.equal(korean.keyword, original.keyword);
      assert.deepEqual(korean.word_limit, original.word_limit);
      assert.deepEqual(
        korean.criteria.map((c) => c.name),
        original.criteria.map((c) => c.name),
      );
      assert.ok(
        korean.criteria.every((c, i) => c.label !== original.criteria[i].label),
      );
      assert.match(korean.final_instruction, /100단어 이내/);
    } else {
      assert.deepEqual(
        korean.reference_information,
        original.reference_information,
      );
      const realTravel = Boolean(original.attraction_data);
      assert.match(
        korean.query,
        realTravel
          ? /2022년 3월 21일부터 23일.*1,800달러/
          : /2022년 3월 13일부터 15일.*1,400달러/,
      );
      assert.deepEqual(
        korean.trip_details.map((d) => d.value),
        realTravel
          ? [
              "Seattle",
              "San Francisco",
              "2022-03-21, 2022-03-22, 2022-03-23",
              "3일",
              "1",
              "$1,800",
            ]
          : [
              "Washington",
              "Myrtle Beach",
              "2022-03-13, 2022-03-14, 2022-03-15",
              "3일",
              "1",
              "$1,400",
            ],
      );
      assert.deepEqual(korean.attraction_reviews, original.attraction_reviews);
      assert.equal(
        korean.planning_rules.length,
        original.planning_rules.length,
      );
      assert.ok(
        korean.planning_rules.every(
          (r, i) =>
            r.rule !== original.planning_rules[i].rule &&
            (r.details ?? []).every(
              (d, j) => d !== original.planning_rules[i].details[j],
            ),
        ),
      );
      assert.match(JSON.stringify(korean.planning_rules), /1박 기준/);
    }
    assert.equal(JSON.stringify(original), before);
    assert.equal(localizeTask(original, "en"), original);
  }
});

test("locale fixes task, model context and the exact saved instructions together while translation never rewrites raw text", () => {
  const original = tasks.find((task) => task.kind === "blocksworld"),
    korean = localizeTask(original, "ko");
  const env = { OPENAI_MODEL: "test-model" };
  const englishConfig = makeConfiguration(env, "test", "test", original);
  const koreanConfig = makeConfiguration(env, "test", "test", korean);
  assert.notEqual(koreanConfig.config_id, englishConfig.config_id);
  assert.equal(koreanConfig.model, englishConfig.model);
  assert.deepEqual(koreanConfig.generation, englishConfig.generation);
  assert.match(koreanConfig.system_prompt, /주황 블록이 빨강 블록 위/);
  assert.doesNotMatch(
    koreanConfig.system_prompt,
    /ground_truth_plan|file_sha256|Korean presentation/,
  );
  assert.deepEqual(taskContext(korean).initial_state, korean.initial_state);
  const instructions = instructionsForTask(korean);
  assert.equal(instructions.task, korean.participant_instruction);
  assert.match(
    instructions.think_aloud,
    /메시지와 최종 답안을 쓰기 전마다.*녹음 종료.*건너뛰기.*한 녹음으로 저장/,
  );
  assert.match(
    instructions.audio_notice,
    /음성과 전사문은 대화 AI에 전달하지 않습니다/,
  );
  assert.match(
    instructions.audio_notice,
    /녹음 버튼을 눌러 시작하고 다시 눌러 끝낼 때까지만 녹음/,
  );
  assert.equal(
    instructionsForTask(original).task,
    original.participant_instruction,
  );
  assert.equal(
    translate("ko", "Play waiting audio, exchange {number}", { number: 2 }),
    "대화 2 응답 대기 음성 재생",
  );
  assert.equal(
    translate("en", "Play waiting audio, exchange {number}", { number: 2 }),
    "Play waiting audio, exchange 2",
  );
  assert.equal(
    translate("ko", "Unknown diagnostic: raw error"),
    "Unknown diagnostic: raw error",
  );
});
