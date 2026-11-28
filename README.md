# CompareThink Pilot

인간–AI 채팅과 연속 think-aloud 음성을 수집하는 웹 기반 연구 파일럿입니다. LiveIdeaBench 기반 연구 아이디어 과제(KIXLAB 키워드 선택)와 샌프란시스코 여행 계획 과제(TravelPlanner 요청 + RealTravel 실제 관광지·리뷰)를 제공하며 세션 시작 전에 선택할 수 있습니다. 원자료와 시간상의 경계를 보존하며, 프롬프트/메시지를 연구상의 move나 node로 정의하지 않습니다. 종료 후 로컬 Whisper 또는 별도 STT API로 전사하여 리뷰할 수 있습니다. 실시간 전사, 자동 node/link 분석, 학습 및 정답 채점은 포함하지 않습니다.

## 실행

Node.js 20 이상, npm, 마이크 녹음과 IndexedDB를 지원하는 최신 브라우저가 필요합니다. Chrome에서 자동 검증했습니다.

```bash
npm install
cp .env.example .env.local
# .env.local에 OPENAI_API_KEY와 연구에 사용할 OPENAI_MODEL 설정
npm run dev
```

`http://localhost:5173`을 엽니다. API 키는 서버의 `.env.local`에만 저장하며 Git에 포함하지 않습니다. `VITE_` 접두사로 키를 설정하지 마세요. 서버는 `/api/tasks`, `/api/config`, `/api/chat`을 제공합니다. 종료 후 전사에는 별도의 `/api/stt/config`, `/api/stt/transcribe`를 사용하며 대화 모델과 연결을 분리합니다.

```bash
npm run typecheck
npm test
npm run test:browser  # 설치된 Google Chrome 사용; 실제 API 호출 없음
npm run build
npm run preview      # http://localhost:4173, API 미들웨어 포함
```

`dist/`만 정적 호스팅하면 모델 API가 동작하지 않습니다. `preview`는 파일럿 로컬 확인용입니다. 원격 참가자 접속은 HTTPS와 Node API 서버를 유지하는 역방향 프록시가 필요합니다. localhost 이외의 일반 HTTP 주소에서는 브라우저가 마이크를 허용하지 않습니다. 프록시에서는 스트림 버퍼링을 끄고 `PILOT_PUBLIC_ORIGIN=https://실제호스트`를 서버에 지정합니다. 기본 실행은 `127.0.0.1`에만 바인딩합니다.

## 참가자 진행

상단 **Language / 언어**에서 **English / 한국어**를 선택할 수 있습니다. 선택은 이 브라우저에 유지되며 `?lang=en` / `?lang=ko` 링크로도 지정할 수 있습니다. **Session setup → Task / 세션 준비 → 과제**에서 과제를 선택하고 마이크를 확인합니다. 과제 수행 화면은 과제와 채팅 패널로 나뉩니다. 앱 버전은 `0.4.0`, 연구 아이디어 과제 버전은 `1.0.0`, 샌프란시스코 여행 계획 과제 버전은 `2.1.0`(목록에서 내린 TravelPlanner 과제는 `1.1.0`), (목록에서 내린) Blocksworld 과제 표현 버전은 `1.2.0`입니다.

언어는 안내 화면에 진입하기 전 선택하며, 안내·과제 수행 중에는 변경하지 못합니다. 한국어 버전은 준비·안내·과제 설명·채팅 UI·종료 리뷰·음성 구간·전사 UI를 번역합니다. 사용자 메시지, 모델 응답, 전사 결과와 원본 오류 기록은 자동 번역하지 않습니다. 서버가 선택한 언어의 과제 설정을 제공하고 config ID에 고정하므로 참가자와 AI에는 같은 과제 내용이 제공됩니다. `session.json`의 `ui_language`, `config.task.language`, 실제 안내문, `task.json`의 번역문·원문·출처 변경 사항으로 제시 언어를 확인할 수 있습니다. 화면 언어와 STT 인식 언어는 별개이며 STT 언어는 서버의 `STT_LANGUAGE` 설정을 따릅니다.

### 관리자와 저장된 세션

초기 화면의 **Participant ID / 참가자 ID**에 `admin`을 입력하고 Enter 또는 **Open admin / 관리 화면 열기**를 누르면 관리 화면으로 진입합니다. 여기서만 **Saved sessions / 저장된 세션** 목록, **Review recording / 기록 검토**, **Download ZIP again / ZIP 다시 받기**를 제공합니다. 일반 준비·안내·진행·종료 화면에는 이전 세션 목록을 표시하거나 불러오지 않습니다. 종료 화면에서는 방금 수행한 현재 세션의 리뷰와 다운로드를 사용할 수 있습니다.

**Back to participant setup / 참가자 준비 화면으로 돌아가기**는 목록과 리뷰를 닫고 새 익명 참가자 ID로 돌아갑니다. 새로고침 후 관리 화면을 보려면 다시 `admin`을 입력해야 합니다. 관리 화면은 현재 origin/브라우저 프로필의 IndexedDB 자료를 보는 로컬 UI 진입 구분이며 비밀번호 기반 서버 인증은 아닙니다. 기존 자료는 삭제하거나 이동하지 않습니다.

1. 과제 선택 → 익명 참가자 ID 확인 → 마이크 테스트 녹음 → 재생하여 본인 목소리 확인.
2. 선택한 과제의 안내와 think-aloud·수집 안내 확인. 연구 아이디어 과제는 선택한 키워드와 좋은 아이디어의 기준, 여행 계획 과제는 여행 요청과 제공된 여행 자료·관광지 리뷰를 확인합니다.
3. **과제 시작**을 누르면 과제 수행 화면이 열립니다. **녹음은 꺼진 상태로 시작**하며 마이크를 열지 않습니다.
4. 메시지를 쓰기 전마다 입력창이 잠기며, 녹음 시작 → 녹음 종료 또는 건너뛰기로 풀립니다(아래 참가자 제어 녹음 참고). 참가자가 상단 **Start recording / 녹음 시작**을 누르면 녹음하고, **Stop recording / 녹음 종료**를 누르면 끝내고 저장합니다. 한 번의 시작–종료가 하나의 녹음 segment입니다. 녹음 중에는 버튼 상태와 경과 시간을, 종료 후에는 "Recording N saved" 같은 저장 결과를 표시하며, 녹음이 AI 대화에 전송되지 않는다는 안내가 옆에 있습니다. 녹음 중에 입력·전송하거나 AI 응답이 시작·완료되어도 녹음은 끊기거나 나뉘지 않습니다. 채팅은 녹음 여부와 관계없이 사용할 수 있습니다. 강제 턴 수, 녹음 횟수, 시간 제한, 특정 탐색을 유도하는 질문은 없습니다.
5. **최종 계획 작성**에서 계획을 직접 작성하고 **최종 계획 제출 및 종료**를 누릅니다. AI 응답은 자동 제출되지 않습니다. 제출 없이 끝내면 불완전 수집으로 남습니다.
6. ZIP 다운로드 및 이벤트 시점의 녹음 재생. 같은 브라우저의 저장된 세션에서 다시 다운로드할 수 있습니다.

마이크 테스트 음성은 세션에 저장하지 않습니다. 테스트 확인 여부 및 테스트 중 오류 메타데이터만 세션 시작 후 기록합니다. 다른 탭과의 동시 수집은 Web Locks 지원 브라우저에서 차단합니다.

### 참가자 제어 녹음 (`collection_policy.audio: "participant_segments"`)

- **쓰기 전 생각 말하기(`collection_policy.think_aloud: "gated-phase-spans-v1"`)**: 메시지를 쓰기 전마다(첫 메시지 포함), 그리고 최종 답안 영역을 열었을 때 입력이 잠깁니다. 녹음 시작 → 녹음 종료를 하거나 **건너뛰기**를 누르면 풀립니다(녹음 중에는 건너뛰기 불가). 나머지 단계에서는 녹음이 선택입니다. 이벤트: `think_aloud_gate_locked`, `think_aloud_gate_opened`(`gate: prompt | final`, `by: recording | skip`), `think_aloud_skipped`, `think_aloud_phase`.
- **단계**: 턴마다 `before_prompt`(쓰기 전; 2번째 턴부터는 직전 답변 직후, **첫 글자를 입력할 때까지**) → `composing` → `waiting`(전송~AI 첫 글자) → `responding`(첫 글자~답변 끝) → 다음 턴 `before_prompt`. 최종 답안 영역은 `before_final` → `final_writing`(첫 글자부터). 최종 답안 영역이 열려 있는 동안 채팅 입력은 닫힙니다.
- **녹음은 단계에서 끊지 않습니다**: 한 번 누른 녹음은 하나의 파일이고, 그 안에 `phase_spans`(`phase`, `turn`, `start_t_ms`, `end_t_ms`)로 단계가 바뀐 정확한 시각을 남깁니다. 전사도 녹음 하나를 통째로 하므로 문맥이 끊기지 않고, 각 전사 문장에는 시작 시각 기준 단계가 붙습니다(화면 표시, `transcriptions.json`의 `cue_phases`, `transcript.txt`의 `(phase, turn n)`). 기존 전사 기록은 바꾸지 않고 표시·내보내기에서 계산합니다.
- **실수로 끄거나 나중에 할 말이 생긴 경우**: 쓰기 전 단계는 첫 글자를 입력할 때까지 이어지므로, 잠금을 푼 뒤 다시 녹음해도 같은 "쓰기 전" 단계로 기록됩니다. 같은 단계·턴에서 다시 녹음하면 `follows_segment_id`로 앞 녹음과 연결합니다. 그 밖의 단계에서도 언제든 다시 녹음할 수 있습니다.
- 입력은 "쓰는 중" 단계에서만 가능합니다. 전송부터 AI 답변이 끝날 때까지 입력창이 닫히므로, 다음 메시지는 항상 쓰기 전 생각 말하기(녹음 또는 건너뛰기)를 거칩니다.
- **단계별 안내 카드**: 입력창 바로 위에 지금 단계와 그 단계의 질문(예: "AI가 생각하는 중입니다. 어떤 답을 기대하는지…", "답변을 읽으면서 눈에 띄는 점과…")을 크게 보여주고, 단계가 바뀔 때 잠깐 강조합니다(움직임 줄이기 설정 시 생략). 쓰기 전 단계는 노란색, 쓰는 중은 파란색, AI 생각·답변 중은 보라색이며 녹음 중에는 빨간 테두리입니다. 녹음 버튼은 이 카드에만 있습니다. 팝업은 AI 답변을 가리고 닫기 클릭이 생각 말하기 흐름을 끊어서 쓰지 않았습니다.
- 녹음이 꺼져 있는 동안에는 마이크 스트림이 없으므로 음성을 수집·저장·업로드하지 않습니다. 녹음을 끝내면 마이크 track을 닫습니다.
- 각 segment(`session.audio_segments[]`)에는 기존 필드(`segment_id`, `start_call_t_ms`, `started_t_ms`, `ended_t_ms`, `mime_type`, `track_settings`, `stop_reason`)에 더해 `session_id`, `participant_id`, `number`(1부터), `start_reason: "participant"`, `start_requested_t_ms`(버튼 누른 시각), `stop_requested_t_ms`, `start_context`를 기록합니다. 모두 선택 필드라 이전 세션 형식과 호환됩니다.
- `start_context`는 녹음 요청 시점에 앱이 실제로 가진 상태만 담습니다: 보낸 메시지 수, 마지막 메시지 ID·역할·상태, AI 요청 진행 여부와 request ID, 최종 답안 칸 열림 여부, 직전 이벤트 sequence. 녹음 중의 변화는 `events.jsonl` 타임라인에서 같은 시간축으로 추적합니다.
- `stop_reason`: `participant_stop`, `session_end`(진행 중 녹음은 세션 종료 시 저장 후 종료), `page_exit`, `track_ended`, `recorder_error`, `unexpected`, 종료 확인 시간 초과 시 `<reason>_timeout`.
- 오디오 청크 저장 방식은 그대로입니다. 약 1초마다 받은 청크를 `segment_id`와 index로 IndexedDB에 add-only 저장하므로, ZIP의 `audio/segment-NNN.*`, 리뷰 재생, 클라이언트·서버 전사가 segment별로 그대로 처리합니다.
- 중복 방지: 시작 중(마이크 여는 중)·종료 중(저장 대기)에는 버튼을 비활성화하고, 엔진도 이 상태의 추가 입력을 무시하므로 빠른 연속 클릭이 녹음·저장을 중복시키지 않습니다.
- "saved"는 해당 segment의 모든 청크가 IndexedDB에 저장된 것을 확인한 뒤에만 표시합니다. 저장이 실패하면 "아직 저장되지 않음"을 표시하고 기존 **Retry saving / 저장 재시도**와 현재 기록 내려받기로 복구합니다. 재시도가 성공해야 saved로 바뀝니다. 저장 실패 중에는 새 녹음을 시작하지 않습니다.
- 마이크 권한 거부·장치 없음·장치 사용 중·녹음 중 마이크 끊김은 화면에 표시하고 `recording_error`(`error_kind` 포함)로 기록합니다. 다시 버튼을 눌러 새 segment로 녹음할 수 있습니다. 녹음 시도 실패와 예기치 않은 중단은 `issues`에 남아 `collection_status: incomplete`가 됩니다. 녹음을 한 번도 하지 않은 세션은 정상 수집으로 분류합니다.
- 페이지 이탈: 진행 중 세션에서는 브라우저의 이탈 경고를 띄웁니다. 이탈하면 이미 전달된 청크(약 1초 단위)까지는 IndexedDB에 남고, 마지막 1초 이내 청크와 segment 종료 시각은 보장하지 않습니다. 이 경우 segment에 `ended_t_ms`가 없어 타임라인이 `uncertain`으로 표시하며, 관리 화면에서 미종료 세션으로 내보낼 수 있습니다.

## 과제 선택·출처·교체

기본값은 연구 아이디어 과제(LiveIdeaBench)입니다. 시작 화면의 **Task** 드롭다운에서 과제를 고르고, 연구 아이디어 과제는 이어서 **Keyword** 드롭다운에서 키워드를 고릅니다. 다음 링크로 미리 지정할 수도 있습니다. 포트는 실제 서버 포트로 바꾸세요.

- `http://localhost:5173/?task=liveidea` (첫 번째 키워드)
- `http://localhost:5173/?task=liveideabench-kixlab-computer-use-agents` (키워드 지정)
- `http://localhost:5173/?task=travelplanner`

정확한 `task_id`도 `?task=` 값으로 사용할 수 있습니다. 시작한 세션의 과제는 고정됩니다. 다른 과제로 바꾸려면 현재 세션을 종료하고 새 세션을 시작하세요. 이전 세션을 재다운로드할 때는 저장된 과제와 자료를 그대로 사용합니다.

Blocksworld는 선택 목록에서 내렸습니다. 코드와 데이터는 남아 있어 `?task=blocksworld` 링크와 이전 세션 리뷰, 자동 테스트에서 계속 사용합니다. 목록 노출 여부는 [`tasks/registry.ts`](tasks/registry.ts)의 `hiddenKinds`로 정합니다.

### 연구 아이디어 과제 (LiveIdeaBench 변형)

- 원본: [LiveIdeaBench](https://github.com/x66ccff/liveideabench) `utils/prompts.json`의 `idea_prompt.description`, 커밋 `2070042eba169ec004eb67642c3cf96b1a7954d0`, MIT 라이선스. 논문: Ruan et al., _Nature Communications_ 17, 3625 (2026).
- 원본은 모델에게 과학 키워드 하나를 주고 100단어 이내 아이디어를 생성시키는 벤치마크입니다. 이 과제는 **참가자가 KIXLAB 연구 주제 키워드 하나를 고르고, AI와 대화하며 아이디어를 직접 작성해 제출**하도록 바꿨습니다. 심사단·보상 문구는 빼고, 단일 키워드라는 최소 맥락과 100단어 제한, 좋은 아이디어의 네 기준(독창성·실현 가능성·명확성·중요성)은 유지했습니다.
- 최종 아이디어는 1개입니다. 100단어(공백 기준, 한국어는 어절)를 넘으면 경고하고, 논문의 제외 기준인 200단어를 넘으면 제출을 막습니다.
- 키워드 목록과 공통 문구는 [`tasks/liveideabench-kixlab.json`](tasks/liveideabench-kixlab.json)에 있습니다. 레지스트리가 키워드마다 과제 하나(`liveideabench-kixlab-<slug>`)로 펼치므로 키워드가 `config_id`에 고정됩니다. 키워드를 바꾸거나 추가할 때는 `version`을 올리고 한국어 표기를 [`tasks/localization.ts`](tasks/localization.ts)에 추가하세요. 키워드 자체는 두 언어 모두 영어 원문으로 AI에 전달합니다.
- 원 벤치마크와 달리 **AI는 웹 검색(Responses API `web_search` 도구)을 쓸 수 있습니다.** 이 설정은 과제 설정과 `config_id`에 고정되며 TravelPlanner·Blocksworld에는 켜지 않습니다. 검색 단계마다 `ai_web_search` 이벤트(검색어 또는 연 URL, 시작/완료 수신 시각)를 남기고 `messages.json`의 해당 AI 메시지 `web_searches`에도 정리합니다. 채점(LLM 심사)은 포함하지 않습니다. 원본 프롬프트 전문은 `task.json`의 `original.idea_prompt`에 남습니다.

### PlanBench Blocksworld

- 공식 [PlanBench](https://github.com/karthikv792/LLMs-Planning/tree/main/plan-bench).
- 원본 경로: `plan-bench/prompts/blocksworld/task_1_plan_generation.json`.
- 원본 파일 커밋: `9bd247838ec314f048f6a37a147201e74d64572d`.
- 선택: **instance_id 2**. 이 항목 안의 **example_instance_ids [1]**은 별개의 예제입니다.
- 원본 query에서 행동 규칙과 **마지막 `[STATEMENT]`의 대상 문제만** 추출합니다. 앞선 예제 상태·예제 풀이 및 `ground_truth_plan` 필드는 포함하지 않습니다. 원본 전체 파일은 런타임/번들/저장소에 넣지 않습니다.
- 참가자 화면과 과제는 영어 또는 한국어로 제공합니다. 원본 규칙·초기 상태·목표를 항목별로 정리하고 행동 이름과 제출 안내를 덧붙였습니다. 블록/규칙/목표와 행동 식별자(`pick-up` 등)는 유지합니다. 한국어 번역 v1 적용 사실, 영어 원문 발췌, 파일 SHA-256, 커밋, 변경 목록은 `task.json`에 남습니다.

Blocksworld 데이터는 [`tasks/blocksworld-instance-2.json`](tasks/blocksworld-instance-2.json)에 있으며 블록 그림은 `initial_stacks`로 렌더링합니다. 문제를 바꾸면 규칙·문구·그림이 일치하는지 확인하세요.

추출 재현:

```bash
# 정답이 포함된 원본은 레포 밖에만 저장
curl -L 'https://raw.githubusercontent.com/karthikv792/LLMs-Planning/9bd247838ec314f048f6a37a147201e74d64572d/plan-bench/prompts/blocksworld/task_1_plan_generation.json' -o /tmp/planbench.json
node scripts/importPlanbench.mjs /tmp/planbench.json 9bd247838ec314f048f6a37a147201e74d64572d
```

추출기는 원본 구조와 대상 조건을 확인하고 예제와 풀이를 제외합니다. 다른 instance를 사용할 때는 추출기와 참가자에게 제시하는 문구를 함께 변경해야 합니다. 참가자 UI에는 정답이 있는 원본 파일로의 직접 링크를 제공하지 않습니다. 출처 URL은 연구용 내보내기 메타데이터에 보존됩니다.

### 샌프란시스코 여행 계획 과제 (TravelPlanner + RealTravel)

기존 TravelPlanner 과제를 대체하는, 실제에 더 가까운 여행 계획 과제입니다. 참가자는 **자기 자신이 가는 여행**으로 생각하고 자신의 관심사와 여행 스타일에 맞게 계획합니다. RealTravel의 사용자 프로필·선호는 사용하지 않습니다.

- 요청·교통·숙소·음식점: TravelPlanner validation **row 18**(Seattle → San Francisco, 2022-03-21~23, 1인, 아래 TravelPlanner와 같은 고정 커밋). **예산은 원문 $900에서 $1,800으로 올렸습니다(과제 2.1.0).** $900에서는 2박 가능한 숙소 7곳 중 보통 항공편·식사로 1~3곳만 남아 사실상 최저가 정답에 가까웠기 때문입니다. $1,800이면 보통 선택으로 5곳(싸게 가면 6곳)을 고를 수 있어 취향이 드러나면서도 제약으로 남습니다. 참가자·AI가 보는 요청 문장과 예산만 바꾸고 원문 요청과 예산은 `original`에, 변경 사유는 `source.changes`에 남깁니다. 항공편 가는 편 19개·오는 편 17개, 자가운전·택시, 음식점 27곳, 숙소 11곳.
- 관광지: [RealTravel](https://github.com/cliftclift/PTS)(Shao et al., _Personal Travel Solver_, [ACL 2025](https://aclanthology.org/2025.acl-long.1339/), 커밋 `acaae87d6f32070c322191b5705bff87ce658d1b`)의 San Francisco 관광지 **200곳**. Google 지도 실제 장소의 설명·분류·평점·리뷰 수·운영 시간·특징과, 장소마다 최대 10개(총 1,914개)의 방문자 리뷰(별점·원문, 작성자 정보 없음)를 씁니다. TravelPlanner의 관광지 20곳은 이 목록으로 바뀝니다. RealTravel의 LLM 장단점 요약은 쓰지 않습니다.
- 숙소·음식점은 두 데이터셋 모두 TravelPlanner 자료입니다(숙소는 다른 도시 이름이 붙은 목록, 리뷰 없음). 기존과 같이 "도시 열을 따른다"는 규칙으로 안내합니다.
- **AI의 리뷰 조회 도구**: AI 지시문에는 관광지 정보(ID 포함)만 들어가고 리뷰는 없습니다. AI는 `get_attraction_reviews`(관광지 ID 최대 10개) 함수 도구로 리뷰를 읽습니다. 서버가 과제 자료에서만 결과를 만들어 모델에 돌려주고 같은 응답을 이어서 스트리밍합니다(한 응답에 최대 4회 조회, 이후에는 `tool_choice: "none"`으로 텍스트 응답). 도구 정의는 `config_id`에 포함됩니다. 지시문은 요청마다 약 3.6만 토큰입니다. 이전 대화의 조회 결과는 다음 요청에 다시 보내지 않으므로 AI는 필요하면 다시 조회합니다. 응답 제한 시간은 300초입니다.
- 기록: AI 조회는 `ai_tool_call`(시작/완료, 인자, 조회한 ID·이름·리뷰 수, 오류) 이벤트와 `messages.json`의 `tool_calls`에 남습니다. 리뷰 본문은 과제 자료(`task.json`의 `attraction_reviews`)에 있으므로 이벤트에는 넣지 않습니다. 참가자가 자료 탭을 바꾸거나 관광지 리뷰를 열고 닫으면 `task_data_viewed` 이벤트가 남습니다. 채팅에는 "Read reviews: …"로 AI가 읽은 장소를 표시합니다.
- 화면: 관광지 탭에서 이름·분류·설명 검색, 평점·Google 리뷰 수 정렬, 장소별 상세 정보와 리뷰 원문 펼치기. 리뷰는 한국어 화면에서도 번역하지 않습니다.
- 계획 규칙: 직접 가는 여행처럼 계획, 정답 일정 없음, 고정 자료 사용, 관광지 리뷰는 2021년까지의 과거 의견, 총비용은 TravelPlanner 공식 평가(`get_total_cost()`)와 같은 방식(PTS의 비용 제약과도 같음: 교통·숙박·식사), 관광지 입장료·시내 이동은 제외.

**라이선스와 데이터 생성**: PTS 저장소와 Google Local 데이터셋 페이지에는 재배포를 허락하는 라이선스가 없습니다(인용 요청만 있음, 2026-11-28 확인). 이 저장소는 공개 저장소이므로 관광지 자료와 리뷰는 **Git에 넣지 않습니다**. 커밋하는 [`tasks/travelplanner-realtravel-row-18.json`](tasks/travelplanner-realtravel-row-18.json)에는 TravelPlanner 자료(CC BY 4.0)와 로컬 파일의 SHA-256만 있습니다. 서버를 실행하는 곳마다 아래처럼 `tasks/local/realtravel-san-francisco.json`(git-ignored)을 만드세요. 파일이 없거나 해시가 다르면 이 과제만 "사용할 수 없음"으로 표시되고(`/api/config` 503, 생성 명령 안내) 다른 과제는 그대로 동작합니다. 자동 테스트도 이 파일이 필요합니다.

```bash
C=8736504ecfc31b7f8b7e40122873c337e83fff7c P=acaae87d6f32070c322191b5705bff87ce658d1b D=/tmp/pts
curl -L "https://huggingface.co/datasets/osunlp/TravelPlanner/resolve/$C/validation.csv" -o /tmp/travelplanner-validation.csv
curl -L "https://huggingface.co/datasets/osunlp/TravelPlanner/resolve/$C/validation_ref_info.jsonl" -o /tmp/travelplanner-validation-ref.jsonl
for f in database/attractions/attractions.csv data_process/2-poi_data_process/meta-city-all-attraction-19976.jsonl data_process/2-poi_data_process/10_selected_reviews.json; do
  mkdir -p "$D/$(dirname $f)" && curl -L "https://raw.githubusercontent.com/cliftclift/PTS/$P/$f" -o "$D/$f"
done
python3 scripts/importRealTravel.py /tmp/travelplanner-validation.csv /tmp/travelplanner-validation-ref.jsonl $C 18 $D $P 1800
```

논문에 쓸 때는 TravelPlanner, PTS(RealTravel), Google Local 데이터셋의 두 논문(UCTopic, ACL 2022; Personalized Showcases, SIGIR 2023)을 인용합니다. 자료를 공개해야 하면 데이터셋 문의처(Jiacheng Li)에 확인하세요.

### TravelPlanner (목록에서 내림)

위 과제로 대체했습니다. `?task=travelplanner-validation-row-0` 링크와 이전 세션 리뷰에서 계속 사용합니다.

[공식 저장소](https://github.com/OSU-NLP-Group/TravelPlanner)와 [공식 데이터셋](https://huggingface.co/datasets/osunlp/TravelPlanner)의 **sole-planning** 자료를 이용한 인간–AI 협업 과제입니다. 원본 도구 환경이나 자동 벤치마크 채점을 실행하는 구성은 아닙니다.

- 데이터셋: `osunlp/TravelPlanner`, 고정 커밋 `8736504ecfc31b7f8b7e40122873c337e83fff7c`.
- 문제: `validation.csv`의 **row 0 (0부터 세는 행 번호)**. Washington → Myrtle Beach, 2022-03-13~15, 3일, 1명, 예산 $1,400.
- 자료: 동일 행의 `validation_ref_info.jsonl`. 관광지 20개, 식당 28개, 숙소 19개, 왕복 항공편·자가운전·택시의 총 9개 자료 섹션을 모두 제공합니다. 표의 원본 열 이름과 값은 유지하며 행을 선별하거나 자르지 않습니다.
- 참가자와 AI가 같은 요청·자료를 받습니다. 날짜와 가격은 원본 벤치마크의 고정 값이며 실제 예약·현재 여행 정보가 아닙니다.
- **계획 규칙(v1.1.0)**: 참가자 화면과 AI 지시문에 같은 규칙을 넣습니다. 자료는 닫힌 벤치마크 sandbox이며 실제 예약·현재 가격을 확인할 필요가 없다는 점, 숙소·식당 이름의 다른 지역명은 무시하고 도시 열을 따른다는 점, 그리고 총비용 계산 방식입니다. 총비용은 공식 평가 코드 `evaluation/hard_constraint.py`의 `get_total_cost()`(커밋 `ed379c497eb8e4d12a3fc988f6f1efb84982499f`)를 따릅니다: 항공편 1인 가격 × 인원, 자가운전·택시 표시 비용, 식사 끼니별 평균 비용 × 인원, 숙박 1박 가격 × 숙박일. 관광지와 시내 이동은 계산하지 않습니다. 상식 제약(식당·관광지 중복 금지, 최소 숙박일 등)은 안내하지 않습니다. 규칙 문구는 [`scripts/importTravelPlanner.py`](scripts/importTravelPlanner.py)의 `PLANNING_RULES`에서 관리합니다.
- 최종 결과는 참가자가 직접 작성한 일자별 여행 일정입니다. 예제 일정, `annotated_plan`, 참조 정답, 평가 피드백은 전달하지 않습니다.
- `task.json`과 `session.json`에 원본 query, 자료 전체, 출처·라이선스·변경 사항·각 소스 파일 SHA-256을 보존합니다.
- 데이터 출처: Xie et al., _TravelPlanner: A Benchmark for Real-World Planning with Language Agents_, ICML 2024. 공식 데이터셋의 라이선스는 **CC BY 4.0**입니다. 저자·출처·라이선스 링크와 변경 내역을 과제 메타데이터와 UI의 출처 설명에도 포함합니다.

재추출은 Python 3 표준 라이브러리만 사용합니다. 원본 전체 데이터는 `/tmp` 등 레포 밖에 저장하세요.

```bash
curl -L 'https://huggingface.co/datasets/osunlp/TravelPlanner/resolve/8736504ecfc31b7f8b7e40122873c337e83fff7c/validation.csv' -o /tmp/travelplanner-validation.csv
curl -L 'https://huggingface.co/datasets/osunlp/TravelPlanner/resolve/8736504ecfc31b7f8b7e40122873c337e83fff7c/validation_ref_info.jsonl' -o /tmp/travelplanner-validation-ref.jsonl
python3 scripts/importTravelPlanner.py /tmp/travelplanner-validation.csv /tmp/travelplanner-validation-ref.jsonl 8736504ecfc31b7f8b7e40122873c337e83fff7c 0
```

### 과제 추가 또는 교체

공통 형식과 과제별 필드는 `tasks/types.ts`, 과제 목록과 기본값은 `tasks/registry.ts`에 있습니다. 새 과제 JSON을 만들고 registry에 등록하면 `/api/tasks` 목록과 선택 UI에 반영됩니다. `task_id`와 `version`을 새로 지정하고 출처·변경 내역을 기록하세요. 같은 종류의 문제 교체는 UI 수정 없이 가능하며, 새 종류의 과제는 전용 패널과 `taskContext()` 분기를 추가합니다.

`taskContext()`는 참가자에게 제시한 과제 내용만 모델 지시문으로 구성하는 허용 목록입니다. 소스 메타데이터나 향후 연구자용 필드를 임의로 모델에 넘기지 마세요. `src/pilot/types.ts`의 `instructionsForTask()`는 선택된 과제에 맞는 안내를 만들며, 생성된 세션은 그 전문과 과제 스냅샷을 보관합니다.

## 모델 설정과 데이터 경계

`server/pilotPlugin.ts`의 `makeConfiguration`에서 모델 설정과 시스템 프롬프트를 구성합니다.

| 서버 환경변수              | 기본값                      | 설명                                                        |
| -------------------------- | --------------------------- | ----------------------------------------------------------- |
| `OPENAI_API_KEY`           | 없음                        | 서버 전용 OpenAI 또는 Bedrock API 키. 없으면 과제 시작 차단 |
| `OPENAI_BASE_URL`          | `https://api.openai.com/v1` | OpenAI 또는 Bedrock의 지역별 Responses API 주소             |
| `OPENAI_PROJECT`           | 미지정                      | 선택 프로젝트. `OpenAI-Project` 헤더로 전송                 |
| `OPENAI_MODEL`             | `gpt-4.1-mini`              | 연구에서 고정할 모델. 가능하면 명시적 모델 snapshot 지정    |
| `OPENAI_MAX_OUTPUT_TOKENS` | `4096`                      | 요청별 출력 한도                                            |
| `OPENAI_TEMPERATURE`       | 미지정                      | 선택 모델에서 지원할 때만 지정                              |
| `OPENAI_REASONING_EFFORT`  | 미지정                      | 선택 모델에서 지원할 때만 지정                              |
| `PILOT_PUBLIC_ORIGIN`      | 없음                        | HTTPS 역방향 프록시에서 사용하는 정확한 외부 origin         |
| `PILOT_ACCESS_TOKENS`      | 없음(API 공개)              | 접속 키 목록. 지정하면 `/api/*`에 `?key=` 링크의 키 필요    |
| `PILOT_ADMIN_TOKENS`       | 없음                        | 연구자 키. 서버 저장 세션 조회(관리 화면)에 필요            |
| `MONGODB_URI`              | 없음(서버 저장 끔)          | 지정하면 세션을 Atlas + 디스크로 자동 업로드                |
| `MONGODB_DB`               | `comparethink`              | 저장할 데이터베이스 이름                                    |
| `PILOT_DATA_DIR`           | `data`                      | 녹음 파일 저장 폴더                                         |
| `STT_AUTO_TRANSCRIBE`      | `on`                        | 업로드가 끝난 세션을 서버가 자동 전사 (`off`로 끄기)        |

설정 변경 뒤 서버를 재시작하세요. 공급자, API base URL, 프로젝트, 모델명, 생성 설정, 시스템 프롬프트 전문, 과제 및 앱 버전을 세션에 복사합니다. 과제별로 이 내용의 SHA-256 `config_id`를 만들고 각 요청에서 확인하므로 서버 설정이 바뀐 진행 중 세션은 HTTP 409로 실패하며 조용히 다른 모델로 전환되지 않습니다. 앱 버전은 package version과 Git commit을 기록합니다. 미커밋 소스는 `-dirty`로 표시합니다.

### Amazon Bedrock Mantle 연결

Bedrock의 OpenAI 호환 Responses API를 지원합니다. [AWS Responses API 문서](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-responses-api.html)와 [프로젝트 설정](https://docs.aws.amazon.com/bedrock/latest/userguide/cost-mgmt-projects.html)에 따라 `.env.local`에 키·주소·모델·프로젝트를 설정합니다. 변수 이름은 `OPENAI_`지만 Bedrock 주소를 사용하면 요청은 AWS로 전송됩니다. Python SDK를 추가로 설치할 필요는 없습니다.

```dotenv
OPENAI_API_KEY=<Bedrock API key>
OPENAI_BASE_URL=https://bedrock-mantle.us-east-1.api.aws/openai/v1
OPENAI_PROJECT=<Bedrock project ID>
OPENAI_MODEL=openai.gpt-6.1-sol
OPENAI_MAX_OUTPUT_TOKENS=4096
```

연결·수집 기능을 테스트할 때는 아래처럼 저가 모델로 설정할 수 있습니다. Mantle us-east-1의 같은 `/openai/v1` 주소를 사용합니다.

```dotenv
OPENAI_MODEL=openai.gpt-6-luna
OPENAI_REASONING_EFFORT=low
```

위 모델/주소 조합은 전달받은 연결 예시입니다. 실제 모델 접근 권한과 프로젝트는 해당 AWS 계정에서 확인해야 합니다. 모델에 따라 Mantle의 base URL 경로가 `/v1` 또는 `/openai/v1`이므로 모델 카드의 연결 예시와 일치시킵니다. `OPENAI_PROJECT`는 선택 사항이며 설정하면 모든 요청의 `OpenAI-Project` 헤더에 넣습니다. 설정 후 dev/preview 서버를 재시작하고 새 세션으로 테스트하세요. `AWS Access Key ID`와 `Secret Access Key`를 사용하는 SigV4 인증은 이 연결 경로에 구현되어 있지 않습니다.

키는 서버에서만 읽고 세션·내보내기에 포함하지 않습니다. 알려진 키 형식이 공급자와 맞지 않으면 준비 상태를 false로 두고 API 요청을 차단합니다. base URL과 프로젝트도 `config_id`에 포함하므로 진행 중 세션에서 연결 대상을 바꿀 수 없습니다. Bedrock 연결의 `provider`는 `bedrock-responses`로 남습니다. 스트리밍과 부분 응답 보존, 원본 이벤트와 음성 매핑은 동일하며, 연구 음성·미전송 초안은 AWS에도 전송하지 않습니다. 별도의 대화 저장을 만들지 않도록 기존 `store:false`를 유지합니다.

과제 목록은 `GET /api/tasks`, 선택한 과제의 설정은 `GET /api/config?task_id=...`로 읽습니다. 생략 시 기본 과제를 반환하며 알 수 없는 ID는 404입니다. 서버는 첫 채팅 요청에서 세션 ID에 설정 ID를 연결하고, 이후 다른 과제·모델 설정을 사용하면 409로 거절합니다. 이 바인딩은 서버 실행 중 메모리에 유지되며, 클라이언트도 세션 생성 시 설정을 고정합니다.

브라우저 → 서버 요청은 `session_id`, `request_id`, `config_id`, `messages[{role,content}]`만 허용합니다. 서버는 자체 task 데이터로 만든 지시문과 채팅 원문만 모델로 전달합니다. 음성 Blob, 입력 초안과 수정 이력, think-aloud, 이벤트, 최종 제출 초안은 전송하지 않습니다. API 키 역시 클라이언트 설정에 포함하지 않습니다. 실패하거나 중단된 AI의 **수신된 텍스트**는 채팅에 보존되며, 후속 요청의 채팅 이력에도 포함됩니다. 새로 보내는 메시지는 별도의 요청 ID를 갖습니다.

[공식 OpenAI 스트리밍 문서](https://developers.openai.com/api/docs/guides/streaming-responses)에 따라 Responses API SSE를 서버에서 읽고 텍스트 delta, 완료, 실패를 브라우저로 중계합니다. `store:false`를 명시합니다. 완료 이벤트 없는 연결 종료, HTTP 오류, 제한으로 인한 incomplete 응답, 명시적 응답 중단을 구분해서 기록하며, 이미 받은 텍스트는 삭제하지 않습니다. 서버 요청 시간 한도는 180초입니다.

## 종료 후 STT: 로컬 시각화 테스트 → 실험용 API

**참가자 브라우저에는 Whisper를 설치하지 않습니다.** 리뷰의 **Generate transcript**를 누르면 저장된 녹음의 복사본을 앱 서버로 보내 전사합니다. 현재 로컬 설정은 Alt의 기존 `large-v3-turbo-q5_0` 모델을 읽는 방식입니다. 원본 녹음과 캡처 이벤트는 수정하지 않습니다. API 모드는 같은 리뷰/저장 형식을 사용하므로 서버 설정만 바꿔 사용할 수 있습니다.

### 로컬 테스트

Python 3, macOS/Xcode 명령행 빌드 도구, FFmpeg가 필요합니다. 실행기와 CMake는 `.local/stt/`에만 설치하며 이 폴더는 Git에서 제외합니다. 기존 Alt 앱·모델·녹음 이력은 변경하지 않고 모델을 다시 다운로드하지도 않습니다.

```bash
bash scripts/setupLocalStt.sh
```

설치 스크립트는 CMake `3.31.6`과 whisper.cpp `v1.9.5`의 커밋 `d1be6fde11ac6e0407606b4e42fe72d34add8037`을 사용합니다. 현재 빌드가 보고하는 버전 문자열은 `1.9.5-dev`이며 결과에 원형 기록합니다. macOS에서는 Metal/Accelerate를 사용하며 Alt의 별도 Core ML 인코더는 이 실행기에 연결하지 않습니다.

`.env.local`:

```dotenv
STT_PROVIDER=local-whisper
STT_LANGUAGE=auto
STT_WHISPER_MODEL="/absolute/path/to/alt/models/whisper-cpp/ggml-large-v3-turbo-q5_0.bin"
# 비우면 이 checkout의 .local/stt/whisper.cpp/build/bin/whisper-cli를 사용
STT_WHISPER_BIN=
# PATH에 없을 때 지정
STT_FFMPEG_BIN=/usr/local/bin/ffmpeg
```

서버를 재시작한 뒤 Complete 또는 관리 화면의 Saved sessions → Review recording에서 **Generate transcript**를 누릅니다. 한국어 UI에서는 **전사문 생성**입니다. 한국어 인식을 명시하려면 `STT_LANGUAGE=ko`, 영어는 `en`, 녹음별 자동 감지는 `auto`입니다. 전사는 번역하지 않으며 협업 AI에 전사 내용이나 음성을 보내지 않습니다. 첫 실행은 모델 로드/컴파일 때문에 더 오래 걸릴 수 있습니다.

### 실험용 API로 전환

현재 API 어댑터는 HTTPS **OpenAI-compatible `/audio/transcriptions`**의 multipart 파일 업로드와 `segments[{start,end,text}]` 응답을 지원합니다. 예를 들어 [OpenAI 파일 전사 API](https://developers.openai.com/api/docs/guides/speech-to-text)의 구간 시각을 제공하는 모델을 사용할 수 있습니다. 실제 실험에 사용할 공급자·모델의 접근 권한과 응답 형식을 확인하고 설정합니다.

```dotenv
STT_PROVIDER=api
STT_API_BASE_URL=https://api.openai.com/v1
STT_API_KEY=<전사용_API_키>
STT_API_MODEL=gpt-4o-transcribe-diarize
STT_API_RESPONSE_FORMAT=diarized_json
STT_LANGUAGE=auto
```

이 예시는 설정 방법이며 유료 STT 호출을 자동 실행하지 않습니다. **대화용 Bedrock 키(`OPENAI_API_KEY`)와 STT 키(`STT_API_KEY`)는 별개이며 서로 대체하지 않습니다.** API 모드에서는 리뷰에 전사 서비스로 음성이 전송된다는 안내와 대상 origin을 표시합니다. 배포 서버에는 Node/FFmpeg와 STT API 설정만 있으면 되고 로컬 Whisper 모델은 필요하지 않습니다. 서버 설정을 바꾸면 리뷰를 새로고침하고 새 전사 시도를 시작하세요. 진행 중 요청의 설정은 바꾸지 않습니다.

- `diarized_json`: 구간의 시작/끝·텍스트·선택적인 speaker 값을 읽습니다. `chunking_strategy=auto`를 보냅니다.
- `verbose_json`: 구간 시각을 요청하며 `timestamp_granularities[]=segment`를 보냅니다. Whisper-compatible 서비스에도 사용할 수 있습니다. OpenAI의 기존 `whisper-1`은 현재 문서상 2027-02-26 종료 예정이므로 신규 실험의 기본값으로 고정하지 않습니다.
- `json`: 시각 없는 텍스트도 보존하되 임의로 발화 시각을 만들지 않습니다. 구간별 재생을 원하면 시간 정보를 반환하는 모델/형식을 선택합니다.
- AWS Transcribe 등 요청·응답 규격이 다른 서비스는 `server/sttPlugin.ts`의 처리 함수를 공통 `TranscriptionResult`로 변환하는 어댑터가 추가로 필요합니다. Bedrock 채팅 엔드포인트 자체를 STT API로 사용하는 구성은 아닙니다.

### 처리·저장·리뷰 형식

- STT는 과제 종료 후 사용자가 요청할 때 실행합니다. 요청에는 녹음과 ID/시각/체크섬만 포함하며 과제 정답·대화·입력 초안은 전사 서비스에 전달하지 않습니다. STT 서버가 외부 API로 보내는 내용은 변환된 오디오·모델·언어/출력 설정뿐입니다.
- 녹음 segment마다 원본 청크를 순서대로 연결해 SHA-256을 확인합니다. FFmpeg로 **별도 사본만** 16 kHz/mono/16-bit PCM으로 변환합니다. 로컬 Whisper는 전체 segment를 처리하고 API 모드는 최대 5분 단위 WAV로 보내 25 MB 파일 제한보다 작게 유지합니다. API 분할 경계에서 문맥이 끊길 수 있으며 프롬프트/턴 경계로 녹음을 자르는 방식은 아닙니다.
- 구간의 `audio_start_ms/audio_end_ms`는 원본 segment 내 추정 시각입니다. `start_t_ms/end_t_ms = segment.started_t_ms + audio_*_ms`로 공통 세션 시간축에 연결합니다. 전사 구간은 연구상의 move/node가 아니며 단어/샘플 수준 정렬을 보장하지 않습니다. 추정 종료 시각이 실제 파일 끝을 약간 넘을 수도 있습니다.
- `TranscriptionRecord`는 `entry_id`, `attempt_id`, 세션/segment ID, 처리 UTC 시각, 상태, 전사 설정, 원본 MIME/크기/해시, 구간·원본 STT 출력·오류를 보존합니다. 로컬 모델 SHA-256/실행기 버전도 기록합니다. 시작과 결과는 각각 **add-only** 레코드이며, 재시도는 새 attempt ID입니다. 실패해도 이전 완료본을 기본 표시로 유지합니다.
- IndexedDB 이름 `comparethink-pilot-v1`은 유지하고 DB version 2에서 `transcriptions` store만 추가합니다. 기존 sessions/events/audio를 지우거나 재작성하지 않습니다. 전사 실패가 원본 세션의 collection_status를 바꾸지는 않습니다. 전사 상태는 별도로 표시합니다.
- 전사 저장 실패 시 탭 메모리에 보존하고 **Retry saving transcript**와 ZIP 내보내기를 제공합니다. ZIP에 `unsaved_entry_ids`/읽기 오류도 표시합니다. 탭을 닫으면 미저장 전사는 잃을 수 있습니다. 진행 중 전사 없이 다시 열린 시작 레코드는 미완료로 표시하며 자동 API 재요청은 하지 않습니다.
- 녹음 1개 업로드 한도는 64 MiB, 변환된 길이는 최대 2시간, 요청 시간 한도는 15분입니다. 현재 STT worker는 한 번에 한 요청을 처리하며 바쁠 때는 429와 재시도 안내를 반환합니다. 완료된 API 조각 이후 실패하면 부분 텍스트와 시각을 반환·저장합니다. 처리용 서버 임시 파일은 완료/실패/취소 후 삭제합니다.
- 전사 텍스트를 누르면 녹음·세션 타임라인·대화 위치가 함께 이동합니다. 자동 전사와 추정 시각은 원음을 들으며 검토하세요.

전사 시도가 있는 ZIP에는 다음 파일이 추가됩니다.

| 파일                  | 내용                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `transcriptions.json` | 시작/성공/실패/부분/중단의 전체 시도, 모델/처리 설정, 원본 체크섬, STT 출력, 표시한 attempt ID, 미저장/읽기 상태 |
| `transcript.txt`      | 기본 표시 전사본과 세션 기준 구간 시각. 시각 없는 텍스트는 Untimed로 구분                                        |
| `transcript.vtt`      | 같은 세션 시계의 자막 구간. 녹음 누락 간격을 압축하지 않음                                                       |

## 수집 범위와 음성 시간 매핑

**전송한 프롬프트, AI 응답, 제출한 최종 답안에 더해 입력 초안의 특정 순간만 수집합니다** (`collection_policy.version: draft-moments-v1`, `draft_capture: true`). 키 입력마다 또는 주기적으로 저장하지 않습니다. 사람의 생각이 프롬프트로 바뀌는 과정, 즉 응답을 읽고 판단하는 구간과 프롬프트를 쓰는 구간을 나누기 위해서입니다. 화면은 바뀌지 않고 참가자 안내문에 수집 사실을 적었습니다.

- `draft_started`: 빈 입력창(메시지 또는 최종 답안)에 글자가 처음 들어온 시각과 그 내용. `ai_busy`가 true면 AI 응답을 기다리는 중에 쓰기 시작한 것입니다.
- `draft_snapshot`: 두 경우에만 남기는 입력창 내용. `reason: before_deletion`은 5자 이상을 한 번에 지우거나 바꾸기 직전 내용이고, `reason: unsent_at_end`는 과제가 끝날 때 보내지 않은 메시지(제출 없이 끝낸 경우 최종 답안 포함)입니다.
- `draft_pasted`: 붙여넣은 텍스트. 대화 속 메시지에서 찾으면 `source`(`ai_message` 또는 `own_message`)와 `source_message_id`를 붙이고, 못 찾으면 `unknown`입니다.
- `final_panel_toggled`: 최종 답안 칸을 열거나 닫은 시각.

초안은 연구 기록에만 저장하며 대화 AI와 전사 서비스에는 보내지 않습니다. 커서·선택 범위·한글 조합(IME) 이벤트는 저장하지 않습니다. 한글 IME 조합 중 Enter 전송 방지와 Shift+Enter 줄바꿈은 유지합니다. 이전 정책(`submitted-chat-v1`, `draft_capture: false`)으로 수집한 세션에는 초안 이벤트가 없습니다.

모든 원본 이벤트에는 다음 필드가 있습니다.

```json
{
  "event_id": "UUID",
  "session_id": "UUID",
  "sequence": 12,
  "t_ms": 12345.678,
  "type": "prompt_sent",
  "payload": {
    "message_id": "USER_MESSAGE_UUID",
    "request_id": "REQUEST_UUID",
    "text": "전송한 프롬프트 원문"
  }
}
```

- `sequence`는 세션 내 1부터 증가하는 순서입니다. 같은 시각이어도 순서를 구분합니다.
- `t_ms = performance.now() - session.clock.start_performance_ms`. 세션 생성 기준의 공통 단조 시간축이며 UTC anchor도 보존합니다. 세션 생성·과제 시작·녹음 시작은 각각 구분합니다.
- 각 요청의 사용자 메시지와 AI 메시지는 `request_id`로 연결하고 `message_id`로 개별 원문을 식별합니다. `ai_request_started`는 사용자 메시지 ID와 대화 이력 메시지 ID도 보존합니다.

| 이벤트                                          | 관찰한 시점                                                                       |
| ----------------------------------------------- | --------------------------------------------------------------------------------- |
| `prompt_sent`                                   | 참가자가 전송을 확정한 시점. 입력을 시작한 시점은 `draft_started`                 |
| `ai_request_started`                            | 클라이언트에서 요청 준비. 로컬 저장 완료를 기다리기 전                            |
| `ai_request_dispatched`                         | 로컬 저장 확인 후 브라우저가 서버로 `fetch`를 호출하는 시점                       |
| `ai_response_headers_received`                  | 서버의 HTTP 응답 헤더를 브라우저가 받은 시점. HTTP 상태도 기록                    |
| `ai_first_text_received`                        | 첫 비어 있지 않은 텍스트 delta 수신. 대응하는 `ai_text_received` 이벤트 ID도 기록 |
| `ai_first_display`                              | 첫 텍스트를 React 화면에 제공하는 시점                                            |
| `ai_paint_observed`                             | React commit 이후 requestAnimationFrame 관찰. 화면 표시의 근사 관찰               |
| `ai_completed` / `ai_interrupted` / `ai_failed` | 클라이언트가 응답 완료·중단·실패를 관찰한 시점                                    |

`ai_text_received`는 이후 스트리밍 조각도 각각 내용과 시각을 남깁니다. `messages.json`에는 요청 전송, HTTP 헤더 수신, 첫 텍스트 수신·표시, 프레임 관찰, 종료 시각을 함께 정리합니다. **모델이 입력을 실제로 받은 시각이나 내부적으로 생성을 시작한 시각은 관찰할 수 없습니다.** 첫 텍스트 수신을 생성 시작이라고 부르지 않습니다. 대기 구간에는 네트워크·서버 대기·모델 추론 등이 포함될 수 있고, 서버와 브라우저 시계가 동기화되었다고 가정하지 않습니다.

녹음은 참가자의 시작·종료 버튼으로만 나뉩니다. 녹음 중의 입력·대기·응답 읽기는 위 경계 때문에 파일을 자르지 않습니다. 녹음하지 않은 시간의 이벤트는 `outside_recording`으로 표시합니다.

- MediaRecorder `start()` 직전 `start_call_t_ms`, `start` 이벤트의 `started_t_ms`, 중단 시각, 실제 MIME과 track 설정을 보존합니다. **음성 위치(초) ≈ `(event.t_ms - segment.started_t_ms) / 1000`**입니다. 하드웨어·브라우저 지연 때문에 샘플 수준 정렬이나 단어 타임스탬프가 아닙니다.
- `start(1000)`으로 약 1초마다 원본 Blob을 저장합니다. 브라우저 사정으로 간격이 길어질 수 있습니다. `received_t_ms`는 Blob 전달 시각이며 음성 경계가 아닙니다. `recorder_timecode_ms`도 원형 보존합니다. echoCancellation/noiseSuppression/autoGainControl은 false로 요청하고 실제 설정도 기록합니다.
- `audio/manifest.json`은 녹음 파일과 원본 청크의 순서·시간 정보를 담습니다. 청크는 단독 재생 가능하다고 가정하지 마세요. segment 내 index 순서로 연결한 파일도 함께 제공합니다.
- **`audio/timeline.json`은 주요 이벤트별 `event_id`, `request_id`, `message_id`, `turn_index`, 세션 시각, 대응 녹음 파일과 재생 위치(초)를 제공합니다.** `turn_index`는 요청 식별을 위한 순번이며 연구상의 move/node 정의가 아닙니다.
- `mapping_status`는 `mapped`(음성 바이트가 있는 segment에 위치 계산 가능), `uncertain`(미종료 segment/수집 정지 의심), `gap`(녹음 중단·mute), `outside_recording`(녹음 범위 밖), `unavailable`(해당 segment에 음성 바이트 없음)입니다. 매핑 불가 시 파일·위치는 `null`입니다. `mapped`도 실제 발화나 무손실 녹음을 보장하지 않습니다. 누락 구간을 이어붙여 숨기지 않습니다.
- 종료 후 **Session review**에서 사람·AI 메시지 원문과 최종 제출을 읽고, 마이크 파형·프롬프트 표시·AI 대기/응답 구간을 같은 세션 시간축으로 확인합니다. 메시지의 재생 버튼이나 타임라인을 선택하면 대응 segment로 전환하고 재생 위치·해당 대화를 함께 강조합니다. 오디오 플레이어에서 이동해도 대화 표시가 따라갑니다.
- 파형은 원본 녹음을 브라우저 안에서 디코딩해 표시하며 읽기 쉽도록 segment별 진폭을 조정합니다. 실제 발화 전사나 발화 구간 검출이 아닙니다. 파형을 디코딩할 수 없어도 원본 다운로드는 유지합니다. 녹음 gap/수집 정지 의심은 타임라인에 표시하고 연결해 숨기지 않습니다.
- 타임라인은 1×/2×/4× 확대와 가로 스크롤을 지원합니다. 세션 시각과 개별 녹음 파일의 재생 위치를 구분하며, 요청별 세부 시각과 전체 이벤트 시각표는 필요할 때 확인할 수 있습니다. 저장된 세션의 **Review recording**에서도 같은 화면을 제공합니다.

### 이벤트 기준 음성 구간 재생

Session review의 각 Exchange 위에서 다음 구간을 선택해 들을 수 있습니다. STT 없이 원본 이벤트에서 계산하며 원본 음성 파일은 자르거나 재인코딩하지 않습니다.

| 화면 구간           | 시간 경계                                                            |
| ------------------- | -------------------------------------------------------------------- |
| Before first prompt | `task_started` → 첫 `prompt_sent`. 첫 Exchange 위에서 재생           |
| Waiting             | `prompt_sent` → `ai_first_display`                                   |
| Response appearing  | `ai_first_display` → `ai_completed` / `ai_interrupted` / `ai_failed` |
| After response      | AI 종료 이벤트 → 다음 `prompt_sent` 또는 최종 제출/과제 종료         |

두 번째 이후 **Previous interval**은 직전의 동일한 정규 구간을 참조합니다. 예를 들어 첫 응답 뒤 구간과 두 번째 프롬프트 직전 구간은 같은 `window_id`이며, 분석용 구간을 중복 생성하지 않습니다. 프롬프트 없이 제출한 세션도 과제 시작부터 제출까지 재생할 수 있습니다.

기본값은 **Include up to 2 s before and after each window**입니다. 체크를 해제하면 기준 구간만 재생합니다. **Event boundaries**는 원래 이벤트 경계, **Playback range**는 앞뒤 맥락을 더한 범위이며 과제 시작/끝을 넘지 않습니다. 타임라인 실선은 이벤트 경계, 점선은 재생 맥락의 끝입니다. 선택한 구간 끝에서 재생이 멈춥니다. 일반 메시지 재생·타임라인 이동·플레이어 직접 조작은 구간 선택을 해제하고 일반 재생으로 돌아갑니다.

첫 텍스트 표시 없이 API가 실패하면 Waiting은 실패까지 이어지고 Response appearing은 만들지 않습니다. 일부 응답 뒤 실패·중단은 실제 종료 이벤트까지 보존합니다. 종료 이벤트가 없으면 다음 프롬프트/제출/과제 종료 또는 마지막 관찰 시점에서 잘라 `censored: true`로 표시하며 완료를 추정하지 않습니다. `ai_first_display`는 뷰에 텍스트를 넘긴 관찰 시각으로, 실제 화면 픽셀 표시나 모델 내부 생성 시작과 같지 않습니다.

녹음 중단·mute·음성 바이트가 없는 범위는 누락으로 남습니다. 하나의 재생 범위에 여러 녹음 부분이 있으면 **Part 1 / Part 2**로 나누어 표시하고, 각 부분 끝에서 멈춥니다. 다음 부분은 사용자가 직접 선택합니다. collector 정지 의심/미종료 녹음은 `uncertain`으로 알립니다. 브라우저 타이머·장치 지연 때문에 재생 정지와 정렬은 샘플 수준 정확도가 아닙니다.

`audio/review_windows.json`은 원본 이벤트로부터 다시 계산할 수 있는 파생 메타데이터입니다. 정규 구간의 ID·종류·시작/끝·duration·경계 원본 `event_id`·요청 연결·응답 상태·censored 여부, Exchange별 구간 참조, `audio`(맥락 없음)와 `default_playback`(앞뒤 최대 2초)의 원본 파일/segment/재생 초 단위 범위·누락 범위를 제공합니다. **이 구간은 연구상의 move/node나 STT 발화 단위를 확정하지 않습니다.** 이벤트와 원음은 기존 형태로 보존하며 기존 저장 세션에도 같은 계산을 적용합니다.

## 수집 이벤트

| 종류          | 이벤트                                                                                                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 세션/과제     | `session_created`, `microphone_test_confirmed`, `task_started`, `task_ended`, `session_ended`                                                                                                                                                                                           |
| 대화          | `prompt_sent`, `ai_request_started`, `ai_request_dispatched`, `ai_response_headers_received`, `ai_first_text_received`, `ai_provider_response`, `ai_text_received`, `ai_first_display`, `ai_paint_observed`, `ai_completed`, `ai_stop_requested`, `ai_interrupted`, `ai_failed`         |
| 음성          | `recording_start_requested`, `recording_started`, `audio_chunk_received`, `recording_stop_requested`, `recording_stopped`, `recording_segment_saved`, `recording_start_cancelled`, `recording_error`, `recording_muted`, `recording_unmuted` (이전 세션: `recording_restart_requested`) |
| 장애/관찰     | `storage_error`, `storage_recovered`, `network_offline`, `network_online`, `collection_gap_started`, `collection_gap_ended`, `collector_heartbeat`, `collector_suspension`, `collector_interrupted`, `visibility_changed`                                                               |
| 과제 자료     | `task_data_viewed` (자료 탭 전환, 관광지 리뷰 열기/닫기), `ai_tool_call` (AI의 리뷰 조회)                                                                                                                                                                                               |
| 입력 초안     | `draft_started`, `draft_snapshot`, `draft_pasted`, `final_panel_toggled`                                                                                                                                                                                                                |
| 제출/내보내기 | `final_submitted`, `export_requested`, `export_error`                                                                                                                                                                                                                                   |

이벤트/텍스트 구간은 관찰 단위이며 move/node가 아닙니다. 추후 연구자가 시간 범위, event ID, message ID를 참조해서 여러 기준의 분절과 link를 별도로 정의할 수 있습니다.

## 점진 저장·복구·내보내기

IndexedDB `comparethink-pilot-v1`(DB version 2)에 `sessions`, `events`, `audio`, `transcriptions` store를 사용합니다. 이벤트와 오디오 청크는 **add-only**로 저장하고, 함께 저장하는 세션 메타데이터만 최신 snapshot으로 갱신합니다. 쓰기는 직렬 트랜잭션이며 원본 이벤트/청크를 덮어쓰지 않습니다. 메시지는 원본 이벤트로부터 재구성합니다.

저장 실패 시 실패한 쓰기와 이후 원자료를 현재 탭 메모리에 유지하고, 새 전송을 차단하며, 저장 재시도와 현재 기록 다운로드를 제공합니다. 재시도는 실패 지점부터 이어집니다. 탭이 살아 있는 동안 메모리 사본으로도 ZIP을 만들 수 있습니다. 저장 실패 상태에서 탭/브라우저를 닫으면 아직 디스크에 쓰지 못한 자료는 복구할 수 없습니다. UI의 저장 오류/대기 상태와 내보낸 `pending_writes`를 확인하세요.

마이크 중단·mute, 저장 실패, 네트워크 offline 및 6초 넘는 이벤트 루프 정지 의심 구간은 `gaps`와 오류 이벤트로 남깁니다. 복구 후에도 그 사실은 지우지 않으며 `collection_status: incomplete`를 유지합니다. 2초 heartbeat는 브라우저 중단의 관찰 보조 자료이며 모든 OS 수준 손실을 감지하지는 못합니다. 시작된 녹음 segment에 byte가 없으면 정상 수집으로 분류하지 않습니다.

페이지 종료는 `pagehide`에서 best-effort로 기록합니다. 강제 종료는 최종 청크나 마지막 미완료 트랜잭션을 잃을 수 있습니다. 저장된 미종료 세션은 내보낼 때 interrupted/incomplete로 표시하고 종료 시각을 만들어내지 않습니다. 새 페이지에서 기존 세션을 같은 시계로 이어서 수집하지 않습니다. 새 수집은 항상 새 UUID입니다.

ZIP 구성:

```text
session.json          # 익명 ID, 설정, 과제·모델·앱 버전, 안내 전문, 시계, 상태, 오류/구간
 task.json            # 실제 제시한 안전한 과제 + 출처·변경 사항·원문 발췌
 events.jsonl         # sequence 순 원본 이벤트
 messages.json        # 사용자/AI 원문, message/request ID, 요청/수신/표시/종료 시각, 응답 상태
 final_answer.txt     # 명시적으로 제출한 원문. 미제출이면 빈 파일
 audio/manifest.json  # 실제 MIME, segment/chunk ID·순서·시간, 누락 구간 및 정렬 한계
 audio/timeline.json  # 요청별 주요 이벤트 → 녹음 파일·재생 위치(초), 매핑 상태 및 시점 정의
 audio/review_windows.json # 이벤트 기준 정규 구간·참조 ID, 앞뒤 맥락 재생 범위·녹음 부분·누락
 audio/segment-001.webm (또는 mp4/ogg/bin) # 원본 청크를 순서대로 연결, 재인코딩 없음
 audio/chunks/...     # 원본 MediaRecorder Blob 각각
```

다운로드는 저장된 데이터를 삭제하지 않습니다. 브라우저 다운로드 취소/차단 여부를 웹 앱이 항상 확인할 수는 없으므로 완료 후 언제든 **ZIP 다시 받기**를 사용할 수 있습니다. 브라우저 저장소는 서버 백업이 아닙니다. 기록은 해당 origin/브라우저 프로필에 남으므로 연구 종료 후 ZIP을 확보하세요.

## 코드 구조와 검증

- `src/pilot/App.tsx`, `style.css`: 마이크 테스트, 안내, 과제, 채팅, 제출, 재다운로드.
- `src/pilot/i18n.tsx`, `translations.ts`: 화면 언어 선택·보존과 한국어 UI 문구. `tasks/localization.ts`: 과제 번역과 출처 변경 기록. TravelPlanner 표의 항목명은 번역하고 고유명사·가격·시간·규칙 등 원자료 값은 그대로 유지합니다.
- `src/pilot/SessionReview.tsx`: 종료/저장 세션의 대화 원문, 실제 녹음 파형, 공통 타임라인, 재생 위치와 대화 연동.
- `src/pilot/reviewWindows.ts`, `AudioWindowControls.tsx`: 이벤트에서 가상 음성 구간·원본 파일 위치를 계산하고 Exchange별 재생 버튼을 표시합니다. 기준/맥락 범위, 실패·미완료·녹음 누락 정책은 이곳에서 변경합니다.
- `src/pilot/engine.ts`: 세션 시계, 전송/AI/음성 생명주기와 원본 이벤트.
- `src/pilot/storage.ts`: IndexedDB 및 재시도 가능한 append 기록 큐.
- `src/pilot/export.ts`: 이벤트 기반 메시지 재구성과 원본 ZIP.
- `src/pilot/timing.ts`: 요청별 시점 정의와 녹음 segment·재생 위치 대응.
- `src/pilot/stream.ts`: 서버/클라이언트 공유 SSE 파서.
- `server/pilotPlugin.ts`: 서버 대화 모델 설정, 허용 필드 검증, Responses API 중계.
- `server/sttPlugin.ts`, `src/pilot/transcriptionTypes.ts`, `TranscriptionPanel.tsx`: 종료 후 전사 provider, 공통 형식, 전사 리뷰와 버전 보존.
- `scripts/setupLocalStt.sh`: checkout 내부의 로컬 Whisper 실행기 설치. 기존 모델은 별도 경로로 참조.
- `tasks/types.ts`, `registry.ts`: 과제 형식, 목록, 기본값, 모델에 제공하는 과제 내용.
- `tasks/*.json`: 예제/정답이 제거된 과제와 출처·참고 자료.
- `src/pilot/TravelTaskPanel.tsx`: 여행 요청·조건 및 원본 여행 자료 표.
- `scripts/importPlanbench.mjs`, `scripts/importTravelPlanner.py`: 공식 원본에서 안전한 과제 추출. `scripts/importRealTravel.py`: TravelPlanner 요청에 RealTravel 관광지·리뷰를 붙인 여행 과제와 로컬 관광지 파일 생성.

`npm test`는 과제 분리, 요청 allowlist, 설정 고정, UTF-8 스트리밍, ZIP 보존, IndexedDB 장애/재시도, 연속 녹음 생명주기를 검사합니다. `npm run test:browser`는 실제 Chrome의 MediaStream/MediaRecorder/IndexedDB/다운로드를 사용합니다. getUserMedia 장치 경계에 Web Audio로 만든 알려진 합성 신호를 주입하고 외부 모델은 제어된 SSE fixture로 대체합니다. 실제 OS 마이크 권한/장치 캡처를 통과한 검증은 아닙니다. 녹음된 Opus를 실제로 디코딩해 입력·대기·응답 중 음성 신호를 확인하고, 요청별 시점/음성 매핑, 초안 미수집, 한글 IME, 부분 응답 실패, 사용자 중단, 마이크 재연결, 저장 오류, 미종료 복구를 검증합니다. 두 과제의 선택·직접 링크·세션 내 과제 교체 차단·TravelPlanner 자료의 참가자/AI 일치·과제별 내보내기도 검사합니다. 실제 사람의 발화 및 실제 모델 API 연결 확인은 파일럿 시작 전 실제 장치에서 별도로 수행하세요.

OS가 가상 장치 캡처를 지원하는 환경에서는 `PILOT_TEST_AUDIO=native npm run test:browser`로 Chromium의 파일 기반 가상 마이크(getUserMedia 실제 경로)를 사용할 수도 있습니다. 이 macOS 자동화 환경에서는 해당 장치 요청이 대기하여 기본 Web Audio fixture로 검증했습니다. Chrome이 설치되어 있지 않으면 `npx playwright install chromium` 후 `PILOT_TEST_BROWSER=chromium npm run test:browser`를 사용하세요.

현재 저장소에는 CompareThink 파일럿의 소스·테스트·문서만 유지합니다. 이전 SimEval/Excalidraw/Audra 코드, 드라이버, 테스트, 문서와 자극 파일은 로컬 백업을 검증한 뒤 정리했습니다. 정리 전 커밋은 `f3b5fff`이며, Git에 기록되지 않았던 수정도 별도의 로컬 작업 트리 백업에 포함했습니다. 로컬 백업은 저장소에 포함하지 않습니다. 기존 `exports/`와 `runs/` 실험 결과는 원래 위치에도 보존합니다.

구체적인 실행 결과와 장치 수준 확인 범위는 [검증 기록](docs/comparethink-verification.md)에 정리했습니다.
