import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";

// Blocksworld is no longer in the task menu but still opens by task link; most capture tests use it.
async function start(
  page: Page,
  // A task kind or an exact task_id, as in a ?task= link.
  task = "blocksworld",
  { record = true } = {},
) {
  await page.goto(`/?task=${task}`);
  await page.getByRole("button", { name: "Start microphone test" }).click();
  await expect(
    page.getByText("Test recording in progress", { exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(500);
  await page
    .getByRole("button", { name: "Stop test recording", exact: true })
    .click();
  await page
    .getByLabel("I played the recording and could hear my voice.")
    .check();
  await page.getByRole("button", { name: "Continue to instructions" }).click();
  const micOpens = await page.evaluate(() => (window as any).__micCalls);
  await page.getByRole("button", { name: "Start task", exact: true }).click();
  // Recording is off at task start and the microphone is not opened.
  await expect(page.getByText("Not recording", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__micCalls)).toBe(micOpens);
  // Writing is locked until the participant thinks aloud or skips.
  await expect(gate(page)).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Message to AI" }),
  ).toBeDisabled();
  if (!record) return;
  await gate(page).getByRole("button", { name: "Skip", exact: true }).click();
  await page
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
}
const gate = (page: Page) =>
  page.getByRole("group", { name: "Think aloud before writing" });
/**
 * Before the next message: waits for the reply to end, then clears the think-aloud gate. A
 * recording carried into the after-reply step is stopped (which unlocks) and restarted, so the
 * scenario keeps recording; otherwise the step is skipped.
 */
async function unlock(page: Page) {
  await expect(
    page.getByRole("button", { name: "Stop response", exact: true }),
  ).toHaveCount(0);
  if (!(await gate(page).isVisible())) return;
  const stop = gate(page).getByRole("button", { name: "Stop recording" });
  if (await stop.isVisible()) {
    await stop.click();
    await expect(gate(page)).toHaveCount(0);
    await page
      .getByRole("button", { name: "Start recording", exact: true })
      .click();
    await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  } else
    await gate(page).getByRole("button", { name: "Skip", exact: true }).click();
  await expect(gate(page)).toHaveCount(0);
}
/** After opening the final answer area: clears its gate (stops a running recording, else skips). */
async function clearFinalGate(page: Page) {
  const finalGate = gate(page);
  await expect(finalGate).toBeVisible();
  const stop = finalGate.getByRole("button", { name: "Stop recording" });
  if (await stop.isVisible()) await stop.click();
  else
    await finalGate.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(finalGate).toHaveCount(0);
}
async function enterAdmin(page: Page) {
  await expect(
    page.getByRole("heading", { name: "Saved sessions", exact: true }),
  ).toHaveCount(0);
  const participant = page.getByRole("textbox", {
    name: "Participant ID",
    exact: true,
  });
  await participant.fill("admin");
  await participant.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Admin", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Saved sessions", exact: true }),
  ).toBeVisible();
}

test("saved sessions are loaded only after entering admin and never appear in participant setup or completion", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as any).__sessionListReads = 0;
    const getAll = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (...args: any[]) {
      if (this.name === "sessions") (window as any).__sessionListReads++;
      return getAll.apply(this, args as any);
    };
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Session setup", exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => (window as any).__sessionListReads)).toBe(0);
  await enterAdmin(page);
  await expect(
    page.getByText("No saved sessions on this browser.", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => (window as any).__testMicStream),
  ).toBeUndefined();
  await page
    .getByRole("button", { name: "Back to participant setup", exact: true })
    .click();
  await start(page);
  await page.waitForTimeout(1100);
  await submit(page, "Admin visibility check");
  await expect(page.locator(".saved-row")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Download ZIP again", exact: true }),
  ).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__sessionListReads)).toBe(0);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Saved sessions", exact: true }),
  ).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__sessionListReads)).toBe(0);
  await enterAdmin(page);
  await expect(page.locator(".saved-row")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Review recording", exact: true })
    .click();
  await expect(page.locator(".review-final")).toContainText(
    "Admin visibility check",
  );
  expect(
    text(await download(page, "Download ZIP again"), "final_answer.txt"),
  ).toBe("Admin visibility check");
  await page.screenshot({
    path: "test-results/admin-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Back to participant setup", exact: true })
    .click();
  await expect(page.locator(".saved-row, .review")).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Admin", exact: true }),
  ).toHaveCount(0);
});

test("Korean selection translates the complete participant and review flow and fixes the presented language in exports", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let transcriptions = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/stt/transcribe")) transcriptions++;
  });
  await page.goto("/?task=blocksworld");
  await page
    .getByRole("combobox", { name: "Language", exact: true })
    .selectOption("ko");
  await expect(
    page.getByRole("heading", { name: "세션 준비", exact: true }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "언어", exact: true }),
  ).toHaveValue("ko");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/setup-korean-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page
    .getByRole("button", { name: "마이크 테스트 시작", exact: true })
    .click();
  await expect(page.getByText("테스트 녹음 중", { exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await page
    .getByRole("button", { name: "테스트 녹음 중지", exact: true })
    .click();
  await page
    .getByLabel("녹음을 재생했고 제 목소리가 들리는 것을 확인했습니다.")
    .check();
  await page.getByRole("button", { name: "안내로 이동", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "행동 규칙", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("주황 블록이 빨강 블록 위에 있어야 합니다.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "언어", exact: true }),
  ).toBeDisabled();
  const shownInstructions = await page
    .locator(".instruction-card p")
    .allTextContents();
  const audioNotice = await page.locator(".notice").innerText();
  await page.screenshot({
    path: "test-results/guide-korean-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "과제 시작", exact: true }).click();
  await expect(page.getByText("녹음 꺼짐", { exact: true })).toBeVisible();
  await expect(
    page.getByText("녹음은 AI 대화에 전송되지 않습니다.", { exact: true }),
  ).toBeVisible();
  // The first message waits for a think-aloud recording (start, then stop) or a skip.
  const koGate = page.getByRole("group", { name: "쓰기 전에 생각 말하기" });
  await expect(koGate).toContainText("쓰기 전에, 지금 떠오르는 생각을 그대로");
  await koGate.getByRole("button", { name: "녹음 시작", exact: true }).click();
  await expect(page.getByText("녹음 중", { exact: true })).toBeVisible();
  await expect(page.getByText("단계: 쓰기 전")).toBeVisible();
  await page.waitForTimeout(600);
  await koGate.getByRole("button", { name: "녹음 종료", exact: true }).click();
  await expect(koGate).toHaveCount(0);
  // "Before writing" lasts until the first keystroke; recording again now still belongs to it.
  await expect(page.getByText("단계: 쓰기 전")).toBeVisible();
  await expect(page.locator(".think-aloud-cue")).toContainText(
    "이제 쓸 수 있습니다",
  );
  // Keep recording while writing, waiting and reading; it is saved in one part per step.
  await page.getByRole("button", { name: "녹음 시작", exact: true }).click();
  await expect(page.getByText("녹음 중", { exact: true })).toBeVisible();
  const input = page.getByRole("textbox", {
    name: "AI에게 보낼 메시지",
    exact: true,
  });
  await unlock(page);
  await input.fill("규칙을 함께 확인해 주세요.");
  await input.dispatchEvent("compositionstart");
  await input.press("Enter");
  await expect(page.locator(".message.user")).toHaveCount(0);
  await input.dispatchEvent("compositionend");
  const sentPrompt = await input.inputValue();
  await input.press("Enter");
  await expect(
    page.getByRole("button", { name: "전송", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "최종 계획 작성", exact: true })
    .click();
  // The final answer has the same think-aloud gate; the running recording is stopped to unlock it.
  await expect(koGate).toContainText("최종 답안을 쓰기 전에");
  await koGate.getByRole("button", { name: "녹음 종료", exact: true }).click();
  await expect(koGate).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "최종 계획", exact: true })
    .fill("참가자가 직접 작성한 최종 계획");
  await page
    .getByRole("button", { name: "최종 계획 제출 및 세션 종료", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "세션 종료", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "마이크 타임라인", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "전사문 생성", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "대화 1 응답 대기 음성 재생", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "선택한 음성 구간", exact: true }),
  ).toContainText("이벤트 경계");
  await page
    .getByRole("button", { name: "구간 재생 중지", exact: true })
    .click();
  await page.screenshot({
    path: "test-results/review-korean-desktop.png",
    fullPage: true,
  });
  const files = await download(page, "세션 ZIP 내려받기");
  const session = parsed(files, "session.json"),
    task = parsed(files, "task.json");
  expect(session.ui_language).toBe("ko");
  expect(task.language).toBe("ko");
  expect(session.instructions.task).toBe(shownInstructions[0]);
  expect(session.instructions.think_aloud).toBe(shownInstructions[1]);
  expect(session.instructions.audio_notice).toBe(audioNotice);
  expect(text(files, "final_answer.txt")).toBe(
    "참가자가 직접 작성한 최종 계획",
  );
  expect(text(files, "events.jsonl")).toContain('"ui_language":"ko"');
  expect(parsed(files, "messages.json")[0].content).toBe(sentPrompt);
  expect(parsed(files, "messages.json")[1].content).toBe(
    "I have checked the task rules and current state.",
  );
  expect(transcriptions).toBe(0);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "저장된 세션", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "참가자 ID", exact: true })
    .fill("admin");
  await page
    .getByRole("button", { name: "관리 화면 열기", exact: true })
    .click();
  await page.getByRole("button", { name: "기록 검토", exact: true }).click();
  await expect(page.locator(".review-final")).toContainText(
    "참가자가 직접 작성한 최종 계획",
  );
  expect(parsed(await download(page, "ZIP 다시 받기"), "task.json")).toEqual(
    task,
  );
  await page
    .getByRole("button", { name: "참가자 준비 화면으로 돌아가기", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "언어", exact: true })
    .selectOption("en");
  await expect(
    page.getByRole("heading", { name: "Session setup", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Language", exact: true }),
  ).toHaveValue("en");
  await page
    .getByRole("combobox", { name: "Language", exact: true })
    .selectOption("ko");
  await page
    .getByRole("combobox", { name: "과제", exact: true })
    .selectOption({ label: "샌프란시스코 여행 계획 과제" });
  await page
    .getByRole("button", { name: "마이크 테스트 시작", exact: true })
    .click();
  await expect(page.getByText("테스트 녹음 중", { exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await page
    .getByRole("button", { name: "테스트 녹음 중지", exact: true })
    .click();
  await page
    .getByLabel("녹음을 재생했고 제 목소리가 들리는 것을 확인했습니다.")
    .check();
  await page.getByRole("button", { name: "안내로 이동", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "여행 요청", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("tab")).toHaveText([
    "교통",
    "숙소",
    "음식점",
    "관광지",
  ]);
  // Every way to travel a route is compared in one table.
  const outbound = page.getByRole("table", {
    name: "2022-03-21 · Seattle → San Francisco",
    exact: true,
  });
  await expect(outbound.getByRole("row")).toHaveCount(22);
  await expect(outbound).toContainText("자가운전");
  await expect(outbound).toContainText("12시간 28분");
  await expect(outbound.getByText("F3534033", { exact: true })).toBeVisible();
  // The original tables, with their original columns, stay available.
  await page.getByText("원본 자료", { exact: true }).click();
  const title = "2022-03-21 Seattle → San Francisco 항공편";
  await page.locator("summary").filter({ hasText: title }).click();
  const flight = page.getByRole("table", { name: title, exact: true });
  await expect(
    flight.getByRole("columnheader", { name: "항공편 번호", exact: true }),
  ).toBeVisible();
  await expect(flight.getByText("F3534033", { exact: true })).toBeVisible();
  // Attraction reviews stay in their original language under a Korean UI.
  await page.getByRole("tab", { name: "관광지", exact: true }).click();
  await expect(page.getByText("관광지 200곳 중 200곳")).toBeVisible();
  await page.getByRole("button", { name: /^The Painted Ladies 리뷰/ }).click();
  await expect(
    page.getByRole("list", { name: "The Painted Ladies 방문자 리뷰" }),
  ).toHaveAttribute("aria-label", "The Painted Ladies 방문자 리뷰");
  await expect(page.locator(".review-list p[lang=en]").first()).toBeVisible();
  const koConfig = await (
    await page.request.get(
      "/api/config?task_id=travelplanner-realtravel-row-18&language=ko",
    )
  ).json();
  const enConfig = await (
    await page.request.get(
      "/api/config?task_id=travelplanner-realtravel-row-18&language=en",
    )
  ).json();
  expect(koConfig.task.attraction_reviews).toEqual(
    enConfig.task.attraction_reviews,
  );
  expect(await page.locator(".travel-query").innerText()).toBe(
    koConfig.task.query,
  );
  expect(koConfig.task.reference_information).toEqual(
    enConfig.task.reference_information,
  );
  expect(koConfig.config_id).not.toBe(enConfig.config_id);
  expect(
    (await page.request.get("/api/config?language=invalid")).status(),
  ).toBe(400);
  const body = {
    session_id: "language-binding-check",
    request_id: "ko-request",
    config_id: koConfig.config_id,
    messages: [{ role: "user", content: "한국어 여행 자료 확인" }],
  };
  expect((await page.request.post("/api/chat", { data: body })).status()).toBe(
    200,
  );
  expect(
    (
      await page.request.post("/api/chat", {
        data: {
          ...body,
          request_id: "en-change",
          config_id: enConfig.config_id,
        },
      })
    ).status(),
  ).toBe(409);
  const requests = await (await page.request.get("/__test/requests")).json();
  const request = requests.find(
    (r: any) => r.input.at(-1).content === "한국어 여행 자료 확인",
  );
  const context = JSON.parse(request.instructions.split("\n\n").at(-1));
  expect(context.query).toBe(koConfig.task.query);
  expect(context.reference_information).toEqual(
    koConfig.task.reference_information,
  );
  await page.screenshot({
    path: "test-results/travelplanner-korean-desktop.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
async function database(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("comparethink-pilot-v1");
      r.onsuccess = () => resolve(r.result);
      r.onerror = reject;
    });
    const read = (store: string) =>
      new Promise<any[]>((resolve, reject) => {
        const r = db.transaction(store).objectStore(store).getAll();
        r.onsuccess = () => resolve(r.result);
        r.onerror = reject;
      });
    const sessions = await read("sessions"),
      events = await read("events"),
      audio = await read("audio");
    db.close();
    return {
      sessions,
      events,
      audio: audio.map(({ blob, ...a }: any) => ({
        ...a,
        blob_size: blob.size,
      })),
    };
  });
}
async function download(page: Page, buttonName = "Download session ZIP") {
  const waiting = page.waitForEvent("download");
  await page
    .getByRole("button", { name: buttonName, exact: true })
    .first()
    .click();
  const d = await waiting;
  const path = await d.path();
  if (!path) throw new Error("Download missing");
  const bytes = await readFile(path);
  return unzipSync(new Uint8Array(bytes));
}
const text = (files: Record<string, Uint8Array>, file: string) =>
  strFromU8(files[file]);
const parsed = (files: Record<string, Uint8Array>, file: string) =>
  JSON.parse(text(files, file));
async function submit(
  page: Page,
  answer = "참가자가 직접 확정한 행동 순서",
  { keepRecording = false } = {},
) {
  await page
    .getByRole("button", { name: "Write final plan", exact: true })
    .click();
  await clearFinalGate(page);
  if (keepRecording) {
    // Record again while writing the final answer, so the submission falls inside a recording.
    await page
      .getByRole("button", { name: "Start recording", exact: true })
      .click();
    await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  }
  await page
    .getByRole("textbox", { name: "Final plan", exact: true })
    .fill(answer);
  await page
    .getByRole("button", {
      name: "Submit final plan and end session",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "Session ended" }),
  ).toBeVisible();
}

test("one recording covers typing, AI wait and response with its steps marked; event seeks and complete export survive reload", async ({
  page,
}) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (e) => browserErrors.push(e.message));
  await start(page);
  const input = page.getByRole("textbox", { name: "Message to AI" });
  await unlock(page);
  await input.fill("첫 번째 초안");
  await page.waitForTimeout(1100);
  await unlock(page);
  await input.fill("수정한 최종 프롬프트");
  // Korean IME Enter must not send even when it looks like a normal Enter keydown.
  await input.dispatchEvent("compositionstart");
  await input.dispatchEvent("keydown", {
    key: "Enter",
    code: "Enter",
    keyCode: 229,
    isComposing: true,
  });
  expect(
    (await database(page)).events.filter((e) => e.type === "prompt_sent"),
  ).toHaveLength(0);
  await input.dispatchEvent("compositionend", { data: "트" });
  await input.press("Enter");
  await expect(
    page.getByText("I have checked the task rules and current state.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({
    path: "test-results/active-desktop.png",
    fullPage: true,
  });
  const during = await database(page);
  expect(during.audio.length).toBeGreaterThanOrEqual(3);
  expect(during.events.some((e) => e.type === "ai_first_display")).toBe(true);
  expect(during.sessions[0].status).toBe("active");
  await submit(page);
  await expect(page.getByText("Complete", { exact: true })).toBeVisible();
  const files = await download(page);
  const meta = parsed(files, "session.json"),
    manifest = parsed(files, "audio/manifest.json");
  const events = text(files, "events.jsonl")
    .trim()
    .split("\n")
    .map((l: string) => JSON.parse(l));
  expect(meta.collection_status).toBe("complete");
  expect(meta.config.model).toBe("fixture-model");
  expect(meta.config.task.language).toBe("en");
  expect(meta.config.task.version).toBe("1.2.0");
  expect(meta.instructions.think_aloud).toContain("while the AI is thinking");
  expect(text(files, "final_answer.txt")).toBe(
    "참가자가 직접 확정한 행동 순서",
  );
  // Drafts are kept for research (never sent to the model, checked below); IME events are not.
  expect(events.some((e: any) => /composition/.test(e.type))).toBe(false);
  expect(
    events.find(
      (e: any) => e.type === "draft_started" && e.payload.field === "prompt",
    )?.payload.text,
  ).toBe("첫 번째 초안");
  expect(
    events.some(
      (e: any) =>
        e.type === "draft_started" && e.payload.field === "final_answer",
    ),
  ).toBe(true);
  expect(events.some((e: any) => e.type === "final_panel_toggled")).toBe(true);
  expect(text(files, "events.jsonl")).toContain("수정한 최종 프롬프트");
  expect(meta.collection_policy).toMatchObject({
    version: "draft-moments-v1",
    draft_capture: true,
    audio: "participant_segments",
  });
  expect(new Set(events.map((e: any) => e.event_id)).size).toBe(events.length);
  expect(
    events.every(
      (e: any, i: number) =>
        e.sequence === i + 1 && (!i || e.t_ms >= events[i - 1].t_ms),
    ),
  ).toBe(true);
  // One recording, never cut at a step: its phase spans follow the steps, back to back.
  const segments = manifest.segments;
  expect(segments).toHaveLength(1);
  const segment = segments[0];
  expect(segment.phase_spans.map((s: any) => [s.phase, s.turn])).toEqual([
    ["before_prompt", 1],
    ["composing", 1],
    ["waiting", 1],
    ["responding", 1],
    ["before_prompt", 2],
    ["before_final", 2],
  ]);
  for (let i = 1; i < segment.phase_spans.length; i++)
    expect(segment.phase_spans[i].start_t_ms).toBe(
      segment.phase_spans[i - 1].end_t_ms,
    );
  // Stopping the recording cleared the final answer's gate.
  expect(segment.stop_reason).toBe("participant_stop");
  expect(segment.mime_type).toContain("audio/webm");
  const sendEvent = events.find((e: any) => e.type === "prompt_sent");
  const firstEvent = events.find((e: any) => e.type === "ai_first_display");
  const timeline = parsed(files, "audio/timeline.json");
  const phases = [
    "prompt_sent",
    "ai_request_started",
    "ai_request_dispatched",
    "ai_response_headers_received",
    "ai_first_text_received",
    "ai_first_display",
    "ai_paint_observed",
    "ai_completed",
  ];
  const markers = phases.map((type) =>
    timeline.markers.find((m: any) => m.type === type),
  );
  expect(markers.map((m: any) => m.sequence)).toEqual(
    markers.map((m: any) => m.sequence).sort((a: number, b: number) => a - b),
  );
  for (const marker of markers) {
    expect(marker.mapping_status).toBe("mapped");
    expect(marker.audio_file).toBe(segment.file);
    expect(marker.audio_position_seconds).toBeCloseTo(
      (marker.t_ms - segment.started_t_ms) / 1000,
      6,
    );
    expect(marker.turn_index).toBe(1);
    expect(marker.request_id).toBe(sendEvent.payload.request_id);
  }
  expect(parsed(files, "messages.json")[1].first_received_t_ms).toBe(
    markers[4].t_ms,
  );
  expect(firstEvent.t_ms).toBeGreaterThan(sendEvent.t_ms);
  // Decode the captured Opus of every part in the browser and verify signal in each.
  const signal = await page.evaluate(
    async (parts) => {
      const context = new AudioContext();
      const out = [];
      for (const audioBase64 of parts) {
        const bytes = Uint8Array.from(atob(audioBase64), (c) =>
          c.charCodeAt(0),
        );
        const buffer = await context.decodeAudioData(bytes.buffer);
        const data = buffer.getChannelData(0);
        const start = Math.floor((buffer.duration / 2) * buffer.sampleRate);
        const end = Math.min(
          start + Math.floor(buffer.sampleRate * 0.05),
          data.length,
        );
        let sum = 0;
        for (let i = start; i < end; i++) sum += data[i] ** 2;
        out.push({
          duration: buffer.duration,
          rms: Math.sqrt(sum / Math.max(1, end - start)),
        });
      }
      await context.close();
      return out;
    },
    segments.map((s: any) => Buffer.from(files[s.file]).toString("base64")),
  );
  expect(signal.every((p) => p.duration > 0 && p.rms > 0.001)).toBe(true);
  await expect(
    page.getByRole("heading", { name: "Conversation", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Microphone timeline", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".review-message.human")).toContainText(
    "수정한 최종 프롬프트",
  );
  await expect(page.locator(".review-message.assistant")).toContainText(
    "I have checked the task rules and current state.",
  );
  await expect(page.locator(".recording-waveform path")).toHaveCount(
    segments.length,
  );
  await page
    .getByRole("button", { name: "Play AI response 1", exact: true })
    .click();
  await expect
    .poll(() =>
      page
        .locator(".review audio")
        .evaluate((a: HTMLAudioElement) => a.currentTime),
    )
    .toBeGreaterThan((firstEvent.t_ms - segment.started_t_ms) / 1000 - 0.1);
  const payloads = await (await page.request.get("/__test/requests")).json();
  const payload = payloads.find((p: any) =>
    p.input.some((m: any) => m.content === "수정한 최종 프롬프트"),
  );
  expect(Object.keys(payload).sort()).toEqual([
    "input",
    "instructions",
    "max_output_tokens",
    "model",
    "store",
    "stream",
  ]);
  expect(payload.input).toEqual([
    { role: "user", content: "수정한 최종 프롬프트" },
  ]);
  expect(JSON.stringify(payload)).not.toMatch(
    /ground_truth_plan|첫 번째 초안|audioBase64|think_aloud/,
  );
  await page.screenshot({
    path: "test-results/completed-desktop.png",
    fullPage: true,
  });
  await page.reload();
  await enterAdmin(page);
  const reexport = await download(page, "Download ZIP again");
  expect(parsed(reexport, "session.json").session_id).toBe(meta.session_id);
  for (const part of segments)
    expect(reexport[part.file]).toEqual(files[part.file]);
  expect(browserErrors).toEqual([]);
});

test("completed review connects multiple exchanges, waveform playback and timeline markers on desktop and mobile", async ({
  page,
}) => {
  await start(page);
  const input = page.getByRole("textbox", { name: "Message to AI" });
  await page.waitForTimeout(800);
  for (const prompt of [
    "First planning question",
    "Follow-up planning question",
  ]) {
    await unlock(page);
    await input.fill(prompt);
    await input.press("Enter");
    await expect(
      page.getByRole("button", { name: "Send", exact: true }),
    ).toBeVisible();
    await page.waitForTimeout(900);
  }
  await submit(page, "My final plan for review");
  const review = page.getByRole("region", {
    name: "Session review",
    exact: true,
  });
  await expect(review.locator(".review-exchange")).toHaveCount(2);
  await expect(review.locator(".review-message.human")).toHaveCount(2);
  await expect(review.locator(".review-message.assistant")).toHaveCount(2);
  const files = await download(page);
  // One waveform per recorded part (each step of each exchange).
  await expect(review.locator(".recording-waveform path")).toHaveCount(
    parsed(files, "audio/manifest.json").segments.length,
  );
  const windows = parsed(files, "audio/review_windows.json");
  expect(windows.windows).toHaveLength(7);
  expect(windows.exchanges[1].before_window_id).toBe(
    windows.exchanges[0].after_window_id,
  );
  const afterFirst = review.getByRole("button", {
    name: "Play after-response audio, exchange 1",
    exact: true,
  });
  const previousSecond = review.getByRole("button", {
    name: "Play previous audio, exchange 2",
    exact: true,
  });
  expect(await previousSecond.getAttribute("data-window-id")).toBe(
    await afterFirst.getAttribute("data-window-id"),
  );
  const context = review.getByRole("checkbox", {
    name: "Include up to 2 s before and after each window",
  });
  await expect(context).toBeChecked();
  await context.uncheck();
  await review
    .getByRole("button", {
      name: "Play waiting audio, exchange 1",
      exact: true,
    })
    .click();
  const selection = review.getByRole("region", {
    name: "Selected audio window",
  });
  await expect(selection.locator(".window-playback-state")).toHaveText(
    "Finished",
  );
  const wait = windows.windows.find(
    (w: any) => w.window_id === windows.exchanges[0].waiting_window_id,
  );
  const current = await review
    .locator("audio")
    .evaluate((a: HTMLAudioElement) => ({
      paused: a.paused,
      time: a.currentTime,
    }));
  expect(current.paused).toBe(true);
  expect(
    Math.abs(current.time - wait.audio.parts[0].audio_end_seconds),
  ).toBeLessThan(0.15);
  await expect(review.locator(".timeline-window-boundary")).toHaveCount(3);
  // Padded playback is visibly distinct from event boundaries, without changing canonical exports.
  await context.check();
  await expect(selection.locator(".window-playback-state")).toHaveText(
    "Playing",
  );
  expect(
    await review
      .locator("audio")
      .evaluate((a: HTMLAudioElement) => a.currentTime),
  ).toBeLessThan(wait.audio.parts[0].audio_start_seconds);
  await selection
    .getByRole("button", { name: "Stop window playback", exact: true })
    .click();
  await expect(selection.locator(".window-playback-state")).toHaveText(
    "Stopped",
  );
  await page.screenshot({
    path: "test-results/audio-window-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/audio-window-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await review
    .getByRole("button", { name: "Jump to AI response 2", exact: true })
    .click();
  await expect(
    review.getByRole("region", { name: "Exchange 2 timing", exact: true }),
  ).toBeVisible();
  await expect(review.locator(".review-exchange.selected")).toContainText(
    "Follow-up planning question",
  );
  await expect(
    review.locator(".review-message.assistant.at-playhead"),
  ).toHaveCount(1);
  await review.locator("audio").evaluate((a: HTMLAudioElement) => a.pause());
  await page.screenshot({
    path: "test-results/review-desktop.png",
    fullPage: true,
  });
  await review
    .getByRole("button", { name: "Jump to human message 1", exact: true })
    .click();
  await expect(review.locator(".review-exchange.selected")).toContainText(
    "First planning question",
  );
  await review.locator("audio").evaluate((a: HTMLAudioElement) => a.pause());
  // Native audio seeking updates the common clock and selects the corresponding exchange.
  const stored = await database(page);
  const secondPrompt = stored.events.filter(
    (e: any) => e.type === "prompt_sent",
  )[1];
  // The part covering the second prompt (a handed-off part covers time until its successor starts).
  const parts = stored.sessions[0].audio_segments;
  const recorded = parts.find((s: any) => {
    const next = parts.find((n: any) => n.segment_id === s.handed_off_to);
    const end = Math.min(s.ended_t_ms, next?.started_t_ms ?? Infinity);
    return (
      s.started_t_ms <= secondPrompt.t_ms + 150 && secondPrompt.t_ms + 150 < end
    );
  });
  await review
    .getByRole("combobox", { name: "Recording segment" })
    .selectOption(recorded.segment_id);
  await expect(review.locator("audio")).toHaveAttribute(
    "data-segment-id",
    recorded.segment_id,
  );
  await expect
    .poll(() =>
      review.locator("audio").evaluate((a: HTMLAudioElement) => a.readyState),
    )
    .toBeGreaterThan(0);
  await review.locator("audio").evaluate(
    (a: HTMLAudioElement, t) => {
      a.currentTime = t;
    },
    (secondPrompt.t_ms - recorded.started_t_ms) / 1000 + 0.15,
  );
  await expect(review.locator(".review-exchange.selected")).toContainText(
    "Follow-up planning question",
  );
  await review
    .getByRole("slider", { name: "Seek session recording" })
    .fill("0");
  await expect(review.locator(".review-exchange.selected")).toHaveCount(0);
  await review
    .getByRole("button", { name: "Play final submission", exact: true })
    .click();
  await expect(review.locator(".review-final.selected")).toHaveCount(1);
  await review.locator("audio").evaluate((a: HTMLAudioElement) => a.pause());
  await review
    .getByRole("combobox", { name: "Timeline zoom" })
    .selectOption("4");
  await expect
    .poll(() =>
      review.locator(".review-timeline-scroll").evaluate((el) => el.scrollLeft),
    )
    .toBeGreaterThan(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    review.getByRole("heading", { name: "Microphone timeline", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      review
        .locator(".timeline-playhead")
        .first()
        .evaluate((el) => {
          const bounds = el.getBoundingClientRect(),
            viewport = el
              .closest(".review-timeline-scroll")!
              .getBoundingClientRect();
          return bounds.left >= viewport.left && bounds.right <= viewport.right;
        }),
    )
    .toBe(true);
  await expect
    .poll(() =>
      review.locator(".review-final .review-message-text").evaluate((el) => {
        const bounds = el.getBoundingClientRect(),
          pane = el.closest(".review-transcript")!.getBoundingClientRect();
        return bounds.top >= pane.top && bounds.bottom <= pane.bottom;
      }),
    )
    .toBe(true);
  await expect
    .poll(() =>
      review
        .getByRole("button", { name: "Jump to final answer", exact: true })
        .evaluate((el) => {
          const point = el.getBoundingClientRect(),
            frame = el
              .closest(".review-timeline-scroll")!
              .getBoundingClientRect();
          return point.left >= frame.left && point.right <= frame.right;
        }),
    )
    .toBe(true);
  await review
    .locator(".review-timeline-scroll")
    .screenshot({ path: "test-results/review-timeline-mobile.png" });
  await page.screenshot({
    path: "test-results/review-mobile.png",
    fullPage: true,
  });
  await page.reload();
  await enterAdmin(page);
  await page
    .getByRole("button", { name: "Review recording", exact: true })
    .click();
  await expect(page.locator(".review-message.human")).toHaveCount(2);
  await expect(page.locator(".review-final")).toContainText(
    "My final plan for review",
  );
  expect(
    parsed(
      await download(page, "Download ZIP again"),
      "audio/review_windows.json",
    ),
  ).toEqual(windows);
});

test("post-task transcripts seek the source recording, survive retries, cancellation, storage failure and reload without entering chat", async ({
  page,
}) => {
  await page.request.post("/__test/stt-mode", { data: { mode: "success" } });
  // One think-aloud recording through the gate (record, then stop) gives one transcribed segment.
  await start(page, "blocksworld", { record: false });
  await gate(page)
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  await page.waitForTimeout(1600);
  await gate(page)
    .getByRole("button", { name: "Stop recording", exact: true })
    .click();
  await expect(gate(page)).toHaveCount(0);
  const input = page.getByRole("textbox", { name: "Message to AI" });
  await unlock(page);
  await input.fill("Help with this planning task");
  await input.press("Enter");
  await expect(
    page.getByRole("button", { name: "Send", exact: true }),
  ).toBeVisible();
  await submit(page);
  const panel = page.getByRole("region", {
    name: "Think-aloud transcript",
    exact: true,
  });
  await panel
    .getByRole("button", { name: "Generate transcript", exact: true })
    .click();
  await expect(panel.locator(".transcript-cue")).toHaveCount(2);
  await panel.locator(".transcript-cue button").nth(1).click();
  await expect
    .poll(() =>
      page
        .locator(".review audio")
        .evaluate((a: HTMLAudioElement) => a.currentTime),
    )
    .toBeGreaterThanOrEqual(1.19);
  await page
    .locator(".review audio")
    .evaluate((a: HTMLAudioElement) => a.pause());
  await page.screenshot({
    path: "test-results/transcript-review-desktop.png",
    fullPage: true,
  });
  const first = await download(page);
  const firstMeta = parsed(first, "transcriptions.json");
  const completed = firstMeta.entries.find(
    (entry: any) => entry.status === "completed",
  );
  expect(completed.result.cues[0].start_t_ms).toBeCloseTo(
    completed.source.started_t_ms + 300,
    3,
  );
  expect(text(first, "transcript.vtt")).toContain("WEBVTT");
  expect(text(first, "transcript.txt")).toContain(
    "먼저 조건을 확인하고 있어요",
  );
  expect(text(first, "messages.json")).not.toContain(
    "먼저 조건을 확인하고 있어요",
  );
  const audioFile = parsed(first, "audio/manifest.json").segments[0].file;
  await page.request.post("/__test/stt-mode", { data: { mode: "fail" } });
  await panel
    .getByRole("button", { name: "Transcribe again", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText("Injected STT failure");
  await expect(panel.locator(".transcript-cue")).toHaveCount(2);
  const failed = await download(page);
  expect(
    parsed(failed, "transcriptions.json").entries.some(
      (e: any) => e.status === "failed",
    ),
  ).toBe(true);
  expect(
    parsed(failed, "transcriptions.json").entries.find(
      (e: any) => e.entry_id === completed.entry_id,
    ),
  ).toEqual(completed);
  expect(failed[audioFile]).toEqual(first[audioFile]);
  await page.request.post("/__test/stt-mode", { data: { mode: "slow" } });
  await panel
    .getByRole("button", { name: "Transcribe again", exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: "Cancel transcription", exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "Cancel transcription", exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: "Transcribe again", exact: true }),
  ).toBeVisible();
  await expect(panel.getByRole("alert")).toContainText("cancelled");
  await expect(panel.locator(".transcript-cue")).toHaveCount(2);
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    (window as any).__restoreTranscriptTransaction = () => {
      IDBDatabase.prototype.transaction = original;
    };
    IDBDatabase.prototype.transaction = function (...args: any[]) {
      if (args[0] === "transcriptions" && args[1] === "readwrite")
        throw new DOMException(
          "Injected transcript quota",
          "QuotaExceededError",
        );
      return original.apply(this, args as any);
    };
  });
  await panel
    .getByRole("button", { name: "Transcribe again", exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: "Retry saving transcript", exact: true }),
  ).toBeVisible();
  const pending = await download(page);
  expect(
    parsed(pending, "transcriptions.json").unsaved_entry_ids.length,
  ).toBeGreaterThan(0);
  await page.evaluate(() => (window as any).__restoreTranscriptTransaction());
  await panel
    .getByRole("button", { name: "Retry saving transcript", exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: "Retry saving transcript", exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await enterAdmin(page);
  await page
    .getByRole("button", { name: "Review recording", exact: true })
    .click();
  await expect(page.locator(".transcript-cue")).toHaveCount(2);
  const again = await download(page, "Download ZIP again");
  const entries = parsed(again, "transcriptions.json").entries;
  expect(entries.some((e: any) => e.status === "interrupted")).toBe(true);
  expect(entries.find((e: any) => e.entry_id === completed.entry_id)).toEqual(
    completed,
  );
  expect(parsed(again, "transcriptions.json").unsaved_entry_ids).toEqual([]);
  expect(again[audioFile]).toEqual(first[audioFile]);
  const chatRequests = await (
    await page.request.get("/__test/requests")
  ).json();
  expect(JSON.stringify(chatRequests)).not.toMatch(
    /먼저 조건을 확인|다음 계획을 생각/,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/transcript-review-mobile.png",
    fullPage: true,
  });
});

test("HTTP failure, partial stream failure and microphone interruption retain data and mark incomplete", async ({
  page,
}) => {
  await start(page);
  const input = page.getByRole("textbox", { name: "Message to AI" });
  await unlock(page);
  await input.fill("FAIL_HTTP");
  await input.press("Enter");
  await expect(
    page.getByText("Failed · received text retained", { exact: true }),
  ).toHaveCount(1);
  await unlock(page);
  await input.fill("FAIL_STREAM");
  await input.press("Enter");
  await expect(
    page.getByText("Partial response retained.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Failed · received text retained", { exact: true }),
  ).toHaveCount(2);
  await page.waitForTimeout(900);
  // Simulate a physical microphone ending through the real track's ended event.
  await page.evaluate(() => {
    for (const track of (window as any).__testMicStream.getAudioTracks()) {
      track.stop();
      track.dispatchEvent(new Event("ended"));
    }
  });
  await expect(page.getByRole("alert")).toContainText(
    "Recording stopped unexpectedly. Audio up to that point is kept.",
  );
  await expect(page.getByText("Not recording", { exact: true })).toBeVisible();
  // The interrupted recording was in the before-writing step: the participant can still skip.
  await expect(
    gate(page).getByRole("button", { name: "Skip", exact: true }),
  ).toBeEnabled();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.waitForTimeout(1100);
  await submit(page, "오류 이후 직접 제출한 최종 계획", {
    keepRecording: true,
  });
  const files = await download(page),
    events = text(files, "events.jsonl");
  expect(parsed(files, "session.json").collection_status).toBe("incomplete");
  expect(events).toContain("recording_error");
  expect(events).toContain("collection_gap_started");
  expect(events).toContain("ai_failed");
  const segments = parsed(files, "audio/manifest.json").segments;
  expect(segments.map((s: any) => s.stop_reason)).toContain("track_ended");
  expect(segments.at(-1).start_reason).toBe("participant");
  const windowData = parsed(files, "audio/review_windows.json");
  expect(windowData.exchanges[0].response_window_id).toBeNull();
  await expect(
    page.getByRole("button", {
      name: "Play response audio, exchange 1",
      exact: true,
    }),
  ).toBeDisabled();
  await page
    .getByRole("checkbox", {
      name: "Include up to 2 s before and after each window",
    })
    .uncheck();
  await page
    .getByRole("button", {
      name: "Play after-response audio, exchange 2",
      exact: true,
    })
    .click();
  const selection = page.getByRole("region", { name: "Selected audio window" });
  await expect(selection).toContainText("gaps are not joined");
  const after = windowData.windows.find(
    (w: any) => w.window_id === windowData.exchanges[1].after_window_id,
  );
  // The reply's last part, the after-reply part up to the interruption, and the new recording.
  expect(after.audio.parts.length).toBeGreaterThanOrEqual(2);
  await expect(
    selection.getByRole("button", { name: /^Play recorded part/ }),
  ).toHaveCount(after.audio.parts.length);
  expect(after.audio.unavailable.length).toBeGreaterThan(0);
  await expect(selection.locator(".window-playback-state")).toHaveText(
    "Finished",
  );
  await expect(
    page.getByRole("combobox", { name: "Recording segment" }),
  ).toHaveValue(after.audio.parts[0].segment_id);
  expect(
    await page
      .locator(".review audio")
      .evaluate((a: HTMLAudioElement) => a.paused),
  ).toBe(true);
  await selection
    .getByRole("button", { name: "Play recorded part 2", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Recording segment" }),
  ).toHaveValue(after.audio.parts[1].segment_id);
  await expect(selection.locator(".window-playback-state")).toHaveText(
    "Playing",
  );
  await selection
    .getByRole("button", { name: "Stop window playback", exact: true })
    .click();
  const timeline = parsed(files, "audio/timeline.json");
  const finalMarker = timeline.markers.find(
    (m: any) => m.type === "final_submitted",
  );
  expect(finalMarker.audio_file).toBe(segments.at(-1).file);
  expect(finalMarker.mapping_status).toBe("mapped");
  await page
    .getByRole("button", { name: "Play final submission", exact: true })
    .click();
  const segmentSelector = page.getByRole("combobox", {
    name: "Recording segment",
  });
  await expect(segmentSelector).toHaveValue(finalMarker.segment_id);
  await expect(page.locator(".review [role=status]")).toContainText(
    "Final submission: session",
  );
  const firstMarker = timeline.markers.find(
    (m: any) => m.type === "prompt_sent",
  );
  await page
    .getByRole("button", { name: "Play Human message 1", exact: true })
    .click();
  await expect(segmentSelector).toHaveValue(firstMarker.segment_id);
  await expect(page.locator(".review [role=status]")).toContainText(
    "Prompt sent: session",
  );
  expect(
    parsed(files, "messages.json").find(
      (m: any) => m.content === "Partial response retained.",
    ).status,
  ).toBe("failed");
  expect(text(files, "final_answer.txt")).toBe(
    "오류 이후 직접 제출한 최종 계획",
  );
});
test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ({ native }) => {
      const original = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      (window as any).__micCalls = 0;
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        (window as any).__micCalls++;
        if ((window as any).__micFailure) {
          const [name, message] = (window as any).__micFailure;
          throw new DOMException(message, name);
        }
        if (native) {
          const stream = await original(constraints);
          (window as any).__testMicStream = stream;
          return stream;
        }
        // Actual browser MediaStream/MediaRecorder; only the device boundary is replaced.
        const context = new AudioContext();
        await context.resume();
        const oscillator = context.createOscillator(),
          gain = context.createGain();
        oscillator.frequency.value = 440;
        gain.gain.value = 0.25;
        const destination = context.createMediaStreamDestination();
        oscillator.connect(gain);
        gain.connect(destination);
        oscillator.start();
        for (const track of destination.stream.getTracks()) {
          const stop = track.stop.bind(track);
          let stopped = false;
          track.stop = () => {
            if (stopped) return;
            stopped = true;
            stop();
            oscillator.stop();
            void context.close().catch(() => {});
          };
        }
        (window as any).__testMicStream = destination.stream;
        return destination.stream;
      };
    },
    { native: process.env.PILOT_TEST_AUDIO === "native" },
  );
});

test("think-aloud gate: writing unlocks after a recording is stopped or skipped, before each message and the final answer; one recording keeps phase spans", async ({
  page,
}) => {
  await page.request.post("/__test/stt-mode", { data: { mode: "success" } });
  const sttSegments: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/stt/transcribe"))
      sttSegments.push(new URL(r.url()).searchParams.get("segment_id") ?? "");
  });
  await start(page, "blocksworld", { record: false });
  const input = page.getByRole("textbox", { name: "Message to AI" });
  await expect(gate(page)).toContainText(
    "Before writing, please say whatever you are thinking.",
  );
  await expect(page.getByText("Step: Before writing")).toBeVisible();
  await page.locator(".chat-panel").screenshot({
    path: "test-results/think-aloud-cue-gate.png",
  });
  // While the gate is shown it holds the only record button.
  const record = page.getByRole("button", { name: "Start recording" });
  await expect(record).toHaveCount(1);
  await expect(
    page.getByText("Recordings are not sent to the AI chat.", { exact: true }),
  ).toBeVisible();
  // Nothing is captured or stored while recording is off.
  await page.waitForTimeout(1200);
  expect((await database(page)).audio).toHaveLength(0);
  const opensBefore = await page.evaluate(() => (window as any).__micCalls);
  // A denied permission is shown; the participant can still skip.
  await page.evaluate(() => {
    (window as any).__micFailure = ["NotAllowedError", "Permission denied"];
  });
  await record.click();
  await expect(page.getByRole("alert")).toContainText(
    "Microphone permission was denied.",
  );
  await expect(input).toBeDisabled();
  await expect(
    gate(page).getByRole("button", { name: "Skip", exact: true }),
  ).toBeEnabled();
  await page.evaluate(() => {
    (window as any).__micFailure = null;
  });
  // A double click starts exactly one recording; Skip is unavailable while it runs.
  await record.dblclick();
  const stop = gate(page).getByRole("button", { name: "Stop recording" });
  await expect(stop).toHaveAttribute("aria-pressed", "true");
  await expect(
    gate(page).getByRole("button", { name: "Skip", exact: true }),
  ).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__micCalls)).toBe(
    opensBefore + 2,
  );
  await expect(page.getByLabel("Recording time")).toHaveText(/00:0[1-9]/, {
    timeout: 3000,
  });
  await expect(input).toBeDisabled();
  // Stopping unlocks writing; "Before writing" lasts until the first keystroke.
  await stop.click();
  await expect(gate(page)).toHaveCount(0);
  await expect(input).toBeEnabled();
  await expect(page.getByText("Step: Before writing")).toBeVisible();
  await expect(page.locator(".think-aloud-cue")).toContainText(
    "You can start writing. If you want to say more first",
  );
  await expect(
    page.getByRole("status").filter({ hasText: "Recording 1 saved" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      (window as any).__testMicStream
        .getTracks()
        .every((t: MediaStreamTrack) => t.readyState === "ended"),
    ),
  ).toBe(true);
  const chunksAfterStop = (await database(page)).audio.length;
  await page.waitForTimeout(1200);
  expect((await database(page)).audio).toHaveLength(chunksAfterStop);
  // An afterthought before typing: record again; it stays in "Before writing" and links back.
  await page
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.waitForTimeout(400);
  await input.fill("Check the rules with me");
  await expect(page.getByText("Step: Writing")).toBeVisible();
  await page.waitForTimeout(500);
  await input.press("Enter");
  await expect(page.getByText("Step: AI is thinking")).toBeVisible();
  await expect(input).toBeDisabled();
  await expect(page.getByText("Step: AI is answering")).toBeVisible();
  await expect(page.locator(".think-aloud-cue")).toContainText(
    "While the reply appears, keep saying whatever you are thinking.",
  );
  await expect(input).toBeDisabled();
  await page.locator(".chat-panel").screenshot({
    path: "test-results/think-aloud-cue-responding.png",
  });
  await expect(
    page.getByText("I have checked the task rules and current state.", {
      exact: true,
    }),
  ).toBeVisible();
  // After the reply the next message is locked again; the same recording keeps running.
  await expect(gate(page)).toContainText(
    "Say what you are thinking. Press Stop recording when you are done",
  );
  await expect(page.getByText("Step: Before writing")).toBeVisible();
  await page.waitForTimeout(600);
  await gate(page).getByRole("button", { name: "Stop recording" }).click();
  await expect(gate(page)).toHaveCount(0);
  // Second message: skip instead of recording.
  await input.fill("One more question");
  await input.press("Enter");
  await expect(gate(page)).toBeVisible();
  await gate(page).getByRole("button", { name: "Skip", exact: true }).click();
  await expect(input).toBeEnabled();
  // The final answer has the same gate (skipped inside submit()).
  await submit(page, "Final plan after thinking aloud");
  const files = await download(page);
  const meta = parsed(files, "session.json");
  const manifest = parsed(files, "audio/manifest.json");
  expect(meta.collection_policy).toMatchObject({
    audio: "participant_segments",
    think_aloud: "gated-phase-spans-v1",
  });
  expect(meta.collection_status).toBe("incomplete"); // the denied attempt is recorded
  expect(meta.issues).toEqual(["recording: Permission denied"]);
  const segments = manifest.segments;
  expect(segments.map((s: any) => [s.phase, s.turn, s.stop_reason])).toEqual([
    ["before_prompt", 1, "participant_stop"],
    ["before_prompt", 1, "participant_stop"],
  ]);
  const [, run] = segments;
  expect(run.follows_segment_id).toBe(segments[0].segment_id);
  // One recording, never cut: its spans follow the steps, back to back.
  expect(run.phase_spans.map((s: any) => [s.phase, s.turn])).toEqual([
    ["before_prompt", 1],
    ["composing", 1],
    ["waiting", 1],
    ["responding", 1],
    ["before_prompt", 2],
  ]);
  expect(run.phase_spans[0].start_t_ms).toBe(run.started_t_ms);
  expect(run.phase_spans.at(-1).end_t_ms).toBe(run.ended_t_ms);
  for (let i = 1; i < run.phase_spans.length; i++)
    expect(run.phase_spans[i].start_t_ms).toBe(run.phase_spans[i - 1].end_t_ms);
  for (const segment of segments) {
    expect(segment.participant_id).toBe(meta.participant_id);
    expect(files[segment.file].length).toBeGreaterThan(0);
    expect(segment.chunks.map((c: any) => c.index)).toEqual(
      segment.chunks.map((_: any, i: number) => i),
    );
  }
  const events = text(files, "events.jsonl")
    .trim()
    .split("\n")
    .map((l: string) => JSON.parse(l));
  expect(
    events
      .filter((e: any) => e.type === "think_aloud_gate_opened")
      .map((e: any) => [e.payload.gate, e.payload.turn, e.payload.by]),
  ).toEqual([
    ["prompt", 1, "recording"],
    ["prompt", 2, "recording"],
    ["prompt", 3, "skip"],
    ["final", 3, "skip"],
  ]);
  expect(
    events.filter((e: any) => e.type === "recording_segment_saved"),
  ).toHaveLength(segments.length);
  // Review plays each recording; transcription runs once per recording, each line tagged with its step.
  const selector = page.getByRole("combobox", { name: "Recording segment" });
  await expect(selector.locator("option")).toHaveCount(segments.length);
  await selector.selectOption(run.segment_id);
  await expect(page.locator(".review audio")).toHaveAttribute(
    "data-segment-id",
    run.segment_id,
  );
  const panel = page.getByRole("region", {
    name: "Think-aloud transcript",
    exact: true,
  });
  await panel
    .getByRole("button", { name: "Generate transcript", exact: true })
    .click();
  await expect(panel.locator(".transcript-cue")).toHaveCount(
    segments.length * 2,
  );
  expect([...sttSegments].sort()).toEqual(
    segments.map((s: any) => s.segment_id).sort(),
  );
  await expect(panel.locator(".transcript-cue .cue-phase-tag")).toHaveCount(
    segments.length * 2,
  );
  const withTranscripts = await download(page);
  const phases = parsed(withTranscripts, "transcriptions.json").cue_phases;
  expect(Object.keys(phases)).toHaveLength(segments.length * 2);
  expect(text(withTranscripts, "transcript.txt")).toMatch(
    /\(before_prompt, turn 1\)/,
  );
});

test("participant can interrupt streaming without losing received text or auto-submitting it", async ({
  page,
}) => {
  await start(page);
  const input = page.getByRole("textbox", { name: "Message to AI" });
  await unlock(page);
  await input.fill("SLOW_STREAM");
  await input.press("Enter");
  await expect(page.getByText("I have checked", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Stop response", exact: true })
    .click();
  await expect(
    page.getByText("Interrupted · received text retained"),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Write final plan", exact: true })
    .click();
  await clearFinalGate(page);
  await page
    .getByRole("textbox", { name: "Final plan", exact: true })
    .fill("UNSUBMITTED_FINAL_PRIVATE");
  await page
    .getByRole("button", {
      name: "End session without submitting",
      exact: true,
    })
    .click();
  const files = await download(page);
  // An unsubmitted final answer stays a draft: kept for research, never submitted.
  expect(text(files, "final_answer.txt")).toBe("");
  const abortedEvents = text(files, "events.jsonl")
    .trim()
    .split("\n")
    .map((line: string) => JSON.parse(line));
  expect(
    abortedEvents.find(
      (e: any) =>
        e.type === "draft_started" && e.payload.field === "final_answer",
    )?.payload.text,
  ).toBe("UNSUBMITTED_FINAL_PRIVATE");
  expect(abortedEvents.some((e: any) => e.type === "final_submitted")).toBe(
    false,
  );
  expect(parsed(files, "session.json").collection_status).toBe("incomplete");
  expect(parsed(files, "messages.json")[1]).toMatchObject({
    content: "I have checked ",
    status: "interrupted",
  });
});

test("storage failure retains memory and earlier disk records; retry appends without replacing prior events", async ({
  page,
}) => {
  await start(page);
  await page.waitForTimeout(1200);
  const before = await database(page);
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    (window as any).__restoreTransaction = () => {
      IDBDatabase.prototype.transaction = original;
    };
    IDBDatabase.prototype.transaction = function (...args: any[]) {
      if (args[1] === "readwrite")
        throw new DOMException("Injected quota failure", "QuotaExceededError");
      return original.apply(this, args as any);
    };
  });
  await unlock(page);
  await page
    .getByRole("textbox", { name: "Message to AI" })
    .fill("저장 실패 중에도 보존할 초안");
  await expect(
    page.getByRole("button", { name: "Retry saving" }),
  ).toBeVisible();
  const emergency = await download(page, "Download current record");
  expect(
    parsed(emergency, "session.json").export.pending_writes,
  ).toBeGreaterThan(0);
  expect(text(emergency, "events.jsonl")).toContain("storage_error");
  // The draft typed during the failure is held in memory and in the emergency export.
  expect(text(emergency, "events.jsonl")).toContain(
    "저장 실패 중에도 보존할 초안",
  );
  await page.evaluate(() => (window as any).__restoreTransaction());
  await page.getByRole("button", { name: "Retry saving" }).click();
  await expect(page.getByRole("button", { name: "Retry saving" })).toHaveCount(
    0,
  );
  await submit(page);
  const files = await download(page),
    events = text(files, "events.jsonl")
      .trim()
      .split("\n")
      .map((line: string) => JSON.parse(line));
  expect(parsed(files, "session.json").collection_status).toBe("incomplete");
  expect(
    events.map((e: any) => e.event_id).slice(0, before.events.length),
  ).toEqual(before.events.map((e: any) => e.event_id));
  expect(events.some((e: any) => e.type === "storage_error")).toBe(true);
  expect(events.some((e: any) => e.type === "storage_recovered")).toBe(true);
  // ...and is written once storage recovers.
  expect(text(files, "events.jsonl")).toContain("저장 실패 중에도 보존할 초안");
});

test("closed tab recovery exports persisted unfinished capture as incomplete without inventing an answer", async ({
  page,
}) => {
  await start(page);
  await unlock(page);
  await page
    .getByRole("textbox", { name: "Message to AI" })
    .fill("미종료 세션의 초안");
  const input = page.getByRole("textbox", { name: "Message to AI" });
  await unlock(page);
  await input.fill("미종료 세션의 전송 프롬프트");
  await input.press("Enter");
  await expect(
    page.getByRole("button", { name: "Send", exact: true }),
  ).toBeVisible();
  await unlock(page);
  await input.fill("보내지 않은 내용");
  await page.waitForTimeout(1300);
  page.on("dialog", (dialog) => dialog.accept());
  await page.reload();
  await enterAdmin(page);
  await expect(
    page.getByRole("heading", { name: "Saved sessions", exact: true }),
  ).toBeVisible();
  const files = await download(page, "Download ZIP again");
  expect(parsed(files, "session.json").collection_status).toBe("incomplete");
  expect(text(files, "events.jsonl")).toContain("미종료 세션의 전송 프롬프트");
  // Drafts saved before the tab closed are kept; no answer is invented from them.
  expect(text(files, "events.jsonl")).toContain("미종료 세션의 초안");
  expect(text(files, "events.jsonl")).toContain("보내지 않은 내용");
  expect(text(files, "final_answer.txt")).toBe("");
  expect(Object.keys(files).some((k) => /^audio\/segment/.test(k))).toBe(true);
  // Chunks delivered (every second) before the tab closed are kept for the recording
  // that was running. Writes during unload itself are best effort and not asserted.
  const recovered = parsed(files, "audio/manifest.json").segments[0];
  expect(recovered.chunks.length).toBeGreaterThan(0);
  expect(recovered.number).toBe(1);
});

test("server rejects model changes and research audio fields; mobile layout has no horizontal overflow", async ({
  page,
}) => {
  const config = await (await page.request.get("/api/config")).json();
  const body = {
    session_id: "s",
    request_id: "r",
    config_id: config.config_id,
    messages: [{ role: "user", content: "hi" }],
  };
  expect(
    (
      await page.request.post("/api/chat", {
        data: { ...body, config_id: "changed" },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await page.request.post("/api/chat", {
        data: { ...body, think_aloud: "private audio" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await page.request.post("/api/chat", {
        data: {
          ...body,
          messages: [{ role: "user", content: "hi", audio: "private" }],
        },
      })
    ).status(),
  ).toBeGreaterThanOrEqual(400);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Microphone check" }),
  ).toBeVisible();
  // Language names remain available in both languages; the participant content is English.
  expect(await page.locator("main").innerText()).not.toMatch(/[가-힣]/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/onboarding-mobile.png",
    fullPage: true,
  });
});

test("AI markdown is rendered safely in chat and review while participant text and exports stay raw", async ({
  page,
}) => {
  await start(page);
  const input = page.getByRole("textbox", { name: "Message to AI" });
  await unlock(page);
  await input.fill("MARKDOWN_REPLY **not bold for me**");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Send", exact: true }),
  ).toBeVisible({ timeout: 10000 });
  const reply = page.locator("article.message.assistant .message-text");
  await expect(reply.locator("strong")).toHaveText("one option");
  await expect(reply.locator("em")).toHaveText("point");
  await expect(reply.locator("li")).toHaveCount(2);
  const link = reply.getByRole("link", { name: "source" });
  await expect(link).toHaveAttribute("href", "https://example.org/paper");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  // Raw HTML is not rendered and unsafe link protocols are removed.
  await expect(reply.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
  await expect(reply.locator('a[href^="javascript"]')).toHaveCount(0);
  await expect(reply).not.toContainText("**");
  // Participant messages are shown exactly as typed.
  await expect(page.locator("article.message.user .message-text")).toHaveText(
    "MARKDOWN_REPLY **not bold for me**",
  );
  await page.screenshot({
    path: "test-results/markdown-chat-desktop.png",
    fullPage: true,
  });
  await submit(page, "Markdown display check");
  await expect(page.locator(".review-message-text.rendered strong")).toHaveText(
    "one option",
  );
  const files = await download(page);
  const saved = parsed(files, "messages.json").find(
    (m: any) => m.role === "assistant",
  );
  expect(saved.content).toContain("Here is **one option**:");
  expect(saved.content).toContain('<img src=x onerror="window.__xss=1">');
});

test("microphone permission failure is visible and does not advance to the task", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Permission denied (fixture)", "NotAllowedError");
    };
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Start microphone test", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Permission denied");
  await expect(
    page.getByRole("button", { name: "Continue to instructions" }),
  ).toBeDisabled();
});

test("San Francisco trip: the participant browses real attraction reviews, the AI looks them up with a tool, and both are logged", async ({
  page,
}) => {
  const local = JSON.parse(
    await readFile("tasks/local/realtravel-san-francisco.json", "utf8"),
  );
  const firstReview: string = local.reviews.A001[0].text;
  await start(page, "travelplanner");
  await expect(
    page.getByRole("heading", {
      name: "San Francisco trip planning task",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(/The new budget is \$1,800/)).toBeVisible();
  await expect(page.locator(".planning-rules")).toContainText(
    "as if you were taking it yourself",
  );
  // Ground options with a thousands separator ("1,300 km") still parse into comparable costs.
  const outbound = page.getByRole("table", {
    name: "2022-03-21 · Seattle → San Francisco",
    exact: true,
  });
  await outbound.getByRole("button", { name: /^Cost/ }).click();
  await expect(outbound.getByRole("row").nth(1)).toContainText("Self-driving");
  await expect(outbound.getByRole("row").nth(1)).toContainText("$65");
  await expect(outbound.getByRole("row").nth(1)).toContainText("1,300 km");
  await page.getByRole("tab", { name: "Attractions", exact: true }).click();
  await expect(page.getByText("200 of 200 attractions")).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Search attractions" });
  await search.fill("museum");
  const matching = local.attractions.filter((a: any) =>
    [a.Name, a.Category, a.Description].some((v) =>
      String(v ?? "")
        .toLowerCase()
        .includes("museum"),
    ),
  ).length;
  await expect(
    page.getByText(`${matching} of 200 attractions`, { exact: true }),
  ).toBeVisible();
  await search.fill("");
  // Sorting by Google review count puts the most-reviewed place first.
  const table = page.getByRole("table", {
    name: "Attractions in San Francisco",
    exact: true,
  });
  await table.getByRole("button", { name: /^Google reviews/ }).click();
  await table.getByRole("button", { name: /^Google reviews/ }).click();
  const most = [...local.attractions].sort(
    (a: any, b: any) => b["Google reviews"] - a["Google reviews"],
  )[0];
  await expect(table.getByRole("row").nth(1)).toContainText(most.Name);
  const open = page.getByRole("button", {
    name: `Reviews of The Painted Ladies (${local.reviews.A001.length})`,
  });
  await open.click();
  await expect(open).toHaveAttribute("aria-expanded", "true");
  const list = page.getByRole("list", {
    name: "Visitor reviews of The Painted Ladies",
  });
  await expect(list.getByRole("listitem")).toHaveCount(
    local.reviews.A001.length,
  );
  await expect(list).toContainText(firstReview.slice(0, 40));
  await page.locator(".attraction-group").screenshot({
    path: "test-results/realtravel-reviews-desktop.png",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1440, height: 1100 });
  // The AI reads reviews through the lookup tool; the reply continues with what it read.
  await unlock(page);
  await page
    .getByRole("textbox", { name: "Message to AI" })
    .fill("LOOK_UP_REVIEWS for A001 please");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByRole("list", { name: "Reviews read by the AI" }),
  ).toHaveText(
    `Read reviews: The Painted Ladies (${local.reviews.A001.length})`,
  );
  await expect(page.locator(".message.assistant").last()).toContainText(
    `Reviews of The Painted Ladies: "${firstReview.slice(0, 30)}"`,
  );
  await expect(
    page.getByRole("button", { name: "Send", exact: true }),
  ).toBeVisible();
  await submit(page, "Day 1: Painted Ladies. Day 2: museums. Day 3: fly home.");
  const files = await download(page);
  const task = parsed(files, "task.json");
  expect(task.task_id).toBe("travelplanner-realtravel-row-18");
  expect(task.version).toBe("2.1.0");
  expect(task.attraction_reviews.A001).toEqual(local.reviews.A001);
  expect(parsed(files, "session.json").collection_status).toBe("complete");
  const ai = parsed(files, "messages.json").find(
    (m: any) => m.role === "assistant",
  );
  expect(ai.tool_calls).toHaveLength(1);
  expect(ai.tool_calls[0].result).toMatchObject({
    attraction_ids: ["A001", "A999"],
    unknown_ids: ["A999"],
    review_count: local.reviews.A001.length,
  });
  const events = text(files, "events.jsonl")
    .trim()
    .split("\n")
    .map((line: string) => JSON.parse(line));
  const viewed = events.filter((e: any) => e.type === "task_data_viewed");
  expect(viewed.map((e: any) => e.payload.view)).toEqual([
    "tab",
    "reviews_opened",
  ]);
  expect(viewed[1].payload).toMatchObject({
    attraction_id: "A001",
    name: "The Painted Ladies",
  });
  expect(
    events
      .filter((e: any) => e.type === "ai_tool_call")
      .map((e: any) => e.payload.phase),
  ).toEqual(["started", "done"]);
  // Review text never enters the session log through the tool events.
  expect(
    JSON.stringify(events.filter((e: any) => e.type === "ai_tool_call")),
  ).not.toContain(firstReview);
  const requests = (
    await (await page.request.get("/__test/requests")).json()
  ).filter((r: any) =>
    r.input.some((m: any) => m.content === "LOOK_UP_REVIEWS for A001 please"),
  );
  expect(requests).toHaveLength(2);
  expect(requests[0].tools.map((t: any) => t.name)).toEqual([
    "get_attraction_reviews",
  ]);
  expect(requests[0].instructions).not.toContain(firstReview);
  expect(requests[0].instructions).toContain('"ID":"A001"');
  const output = requests[1].input.at(-1);
  expect(output.type).toBe("function_call_output");
  expect(JSON.parse(output.output).results[0].reviews).toEqual(
    local.reviews.A001,
  );
  const context = JSON.parse(requests[0].instructions.split("\n\n").at(-1));
  expect(context.reference_information).toEqual(task.reference_information);
  expect(context.attraction_reviews).toBeUndefined();
});

test("the replaced TravelPlanner task still opens by link and supplies the same complete travel data to the participant and AI", async ({
  page,
}) => {
  await start(page, "travelplanner-validation-row-0");
  await expect(
    page.getByRole("heading", {
      name: "TravelPlanner itinerary task",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Initial state", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Task", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText(/within a budget of \$1,400/)).toBeVisible();
  const outbound = page.getByRole("table", {
    name: "2022-03-13 · Washington → Myrtle Beach",
    exact: true,
  });
  await expect(outbound.getByText("F3792603", { exact: true })).toBeVisible();
  // Sorting by cost puts self-driving ($34) first; values are formatted, not changed.
  await outbound.getByRole("button", { name: /^Cost/ }).click();
  await expect(outbound.getByRole("row").nth(1)).toContainText("Self-driving");
  await expect(outbound.getByRole("row").nth(1)).toContainText("$34");
  await expect(
    page.getByRole("heading", { name: "Planning rules", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".planning-rules")).toContainText(
    "the listed price is per night",
  );
  await page.getByRole("tab", { name: "Restaurants", exact: true }).click();
  const restaurants = page.getByRole("table", {
    name: "Restaurants in Myrtle Beach",
    exact: true,
  });
  await expect(restaurants.getByRole("row")).toHaveCount(29);
  await page.getByRole("tab", { name: "Accommodations", exact: true }).click();
  const stays = page.getByRole("table", {
    name: "Accommodations in Myrtle Beach",
    exact: true,
  });
  await expect(stays.getByRole("row")).toHaveCount(20);
  await stays.getByRole("button", { name: /^Price per night/ }).click();
  await expect(stays.getByRole("row").nth(1)).toContainText("$107");
  // Websites are not offered as links in this closed scenario.
  await page.getByRole("tab", { name: "Attractions", exact: true }).click();
  await expect(page.locator(".travel-data a")).toHaveCount(0);
  // The wide view shows the same data over the page and closes with Escape.
  await page.getByRole("button", { name: "Wide view", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Travel data" })).toBeVisible();
  await page.screenshot({
    path: "test-results/travelplanner-wide-view.png",
    fullPage: false,
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("tab", { name: "Transportation", exact: true }).click();
  await unlock(page);
  await page
    .getByRole("textbox", { name: "Message to AI" })
    .fill("Help me prepare the TravelPlanner itinerary.");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByText(
      "I can help prepare a day-by-day itinerary using the supplied travel data.",
      { exact: true },
    ),
  ).toBeVisible();
  // Text can be visible before the terminal SSE event. This scenario submits after completion.
  await expect(
    page.getByRole("button", { name: "Send", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/travelplanner-desktop.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await submit(
    page,
    "My test itinerary: Day 1, Day 2, Day 3. This is a collection test.",
  );
  const files = await download(page);
  const meta = parsed(files, "session.json"),
    task = parsed(files, "task.json");
  expect(meta.collection_status).toBe("complete");
  expect(meta.config.task.kind).toBe("travelplanner");
  expect(task.task_id).toBe("travelplanner-validation-row-0");
  expect(task.source.row_index).toBe(0);
  expect(meta.instructions.task).toContain("day-by-day itinerary");
  expect(meta.instructions.task).not.toContain("action sequence");
  expect(Object.keys(task.reference_information)).toHaveLength(9);
  expect(text(files, "final_answer.txt")).toContain("My test itinerary");
  const events = text(files, "events.jsonl")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events.find((e) => e.type === "task_started").payload.task_id).toBe(
    task.task_id,
  );
  const requests = await (await page.request.get("/__test/requests")).json();
  const request = requests.find((r: any) =>
    r.input.some(
      (m: any) => m.content === "Help me prepare the TravelPlanner itinerary.",
    ),
  );
  const context = JSON.parse(request.instructions.split("\n\n").at(-1));
  expect(context.query).toBe(task.query);
  expect(context.reference_information).toEqual(task.reference_information);
  expect(context.planning_rules).toEqual(task.planning_rules);
  expect(task.version).toBe("1.1.0");
  expect(request.instructions).not.toMatch(
    /red block|ground_truth_plan|annotated_plan/,
  );
  expect(request.tools).toBeUndefined();
  expect(request.instructions).not.toMatch(/search the web/);
  await page.reload();
  await enterAdmin(page);
  await expect(
    page
      .locator(".saved-row")
      .getByText("TravelPlanner itinerary task", { exact: true }),
  ).toBeVisible();
  const again = await download(page, "Download ZIP again");
  expect(parsed(again, "task.json")).toEqual(task);
});

test("research idea task: the chosen keyword is fixed for participant and AI, the word limit gates submission, and export keeps the keyword", async ({
  page,
}) => {
  await page.goto("/");
  const selection = page.getByRole("combobox", { name: "Task", exact: true });
  await expect(selection).toHaveValue("liveidea");
  const keyword = page.getByRole("combobox", { name: "Keyword", exact: true });
  await expect(keyword.locator("option")).toHaveCount(9);
  await keyword.selectOption({ label: "Computer-Use Agents" });
  await expect(page).toHaveURL(/task=liveideabench-kixlab-computer-use-agents/);
  await page.reload();
  await expect(keyword).toHaveValue("liveideabench-kixlab-computer-use-agents");
  // Switching to a kind without keywords removes the keyword choice.
  await selection.selectOption("travelplanner");
  await expect(keyword).toHaveCount(0);
  await start(page, "liveidea");
  await expect(
    page.getByRole("heading", { name: "Research idea task", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".idea-keyword")).toContainText(
    "Human-AI Collaboration",
  );
  await unlock(page);
  await page
    .getByRole("textbox", { name: "Message to AI" })
    .fill("Help me brainstorm an idea.");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByRole("list", { name: "Web searches by the AI" }),
  ).toHaveText("Searched the web: human-AI collaboration 2026");
  await expect(
    page.getByRole("button", { name: "Send", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Write final idea", exact: true })
    .click();
  await clearFinalGate(page);
  const box = page.getByRole("textbox", { name: "Final idea", exact: true });
  const submitIdea = page.getByRole("button", {
    name: "Submit final idea and end session",
    exact: true,
  });
  await box.fill(Array(150).fill("word").join(" "));
  await expect(page.locator(".word-count")).toContainText(
    "150 / 100 words · Longer than the 100-word target.",
  );
  await expect(submitIdea).toBeEnabled();
  await box.fill(Array(201).fill("word").join(" "));
  await expect(page.locator(".word-count")).toContainText(
    "Over the 200-word limit",
  );
  await expect(submitIdea).toBeDisabled();
  await page.screenshot({
    path: "test-results/liveidea-desktop.png",
    fullPage: true,
  });
  const idea = "A shared plan view that lets people correct an agent mid-task.";
  await box.fill(idea);
  await expect(page.locator(".word-count")).toHaveText("11 / 100 words");
  await submitIdea.click();
  await expect(
    page.getByRole("heading", { name: "Session ended" }),
  ).toBeVisible();
  const files = await download(page);
  const meta = parsed(files, "session.json"),
    task = parsed(files, "task.json");
  expect(meta.collection_status).toBe("complete");
  expect(task.kind).toBe("liveidea");
  expect(task.keyword).toBe("Human-AI Collaboration");
  expect(task.source.commit).toBe("2070042eba169ec004eb67642c3cf96b1a7954d0");
  expect(text(files, "final_answer.txt")).toBe(idea);
  const requests = await (await page.request.get("/__test/requests")).json();
  const request = requests.find((r: any) =>
    r.input.some((m: any) => m.content === "Help me brainstorm an idea."),
  );
  const context = JSON.parse(request.instructions.split("\n\n").at(-1));
  expect(context.keyword).toBe("Human-AI Collaboration");
  expect(request.instructions).not.toMatch(/reward|review panel|red block/);
  expect(request.tools).toEqual([{ type: "web_search" }]);
  // Each search step is kept as a raw event and summarised on its AI message.
  const events = text(files, "events.jsonl")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const searches = events.filter((e) => e.type === "ai_web_search");
  expect(searches.map((e) => e.payload.phase)).toEqual(["started", "done"]);
  expect(searches[1].payload.action).toEqual({
    type: "search",
    query: "human-AI collaboration 2026",
  });
  const reply = parsed(files, "messages.json").find(
    (m: any) => m.role === "assistant",
  );
  expect(reply.web_searches).toHaveLength(1);
  expect(reply.web_searches[0].status).toBe("completed");
});

test("task links and switching work before capture, and the server rejects a task change within a chat session", async ({
  page,
}) => {
  const catalog = await (await page.request.get("/api/tasks")).json();
  expect([...new Set(catalog.tasks.map((t: any) => t.kind))]).toEqual([
    "liveidea",
    "travelplanner",
    "blocksworld",
  ]);
  expect(
    catalog.tasks.filter((t: any) => t.hidden).map((t: any) => t.task_id),
  ).toEqual([
    "travelplanner-validation-row-0",
    "planbench-blocksworld-task1-instance2",
  ]);
  expect(JSON.stringify(catalog)).not.toContain("reference_information");
  const block = await (
    await page.request.get(
      "/api/config?task_id=planbench-blocksworld-task1-instance2",
    )
  ).json();
  const travel = await (
    await page.request.get("/api/config?task_id=travelplanner-validation-row-0")
  ).json();
  expect(travel.config_id).not.toBe(block.config_id);
  expect((await page.request.get("/api/config?task_id=unknown")).status()).toBe(
    404,
  );
  const sessionId = `binding-${Date.now()}`;
  const first = await page.request.post("/api/chat", {
    data: {
      session_id: sessionId,
      request_id: "r1",
      config_id: block.config_id,
      messages: [{ role: "user", content: "Check task binding" }],
    },
  });
  expect(first.status()).toBe(200);
  const changed = await page.request.post("/api/chat", {
    data: {
      session_id: sessionId,
      request_id: "r2",
      config_id: travel.config_id,
      messages: [{ role: "user", content: "Switch within session" }],
    },
  });
  expect(changed.status()).toBe(409);
  await page.goto("/?task=travelplanner");
  const selection = page.getByRole("combobox", { name: "Task", exact: true });
  await expect(selection).toHaveValue("travelplanner");
  // Retired tasks are not offered in the menu, but their links still select them.
  await expect(selection.locator("option")).toHaveText([
    "Research idea task",
    "San Francisco trip planning task",
  ]);
  await page.goto("/?task=travelplanner-validation-row-0");
  await expect(selection).toHaveValue("travelplanner");
  await expect(selection.locator("option:checked")).toHaveText(
    "TravelPlanner itinerary task",
  );
  await page.goto("/?task=blocksworld");
  await expect(selection).toHaveValue("blocksworld");
  await page.reload();
  await expect(selection).toHaveValue("blocksworld");
  await selection.selectOption("travelplanner");
  await expect(page).toHaveURL(/task=travelplanner/);
  await expect(selection.locator("option")).toHaveCount(2);
  await page.goto("/?task=unknown");
  await expect(page.getByRole("alert")).toContainText("Unknown task");
  await selection.selectOption("travelplanner");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/task-selection-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
