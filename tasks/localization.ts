import type { Task } from "./types";

// Human-reviewed presentation translations; benchmark IDs, source excerpts and reference values stay intact.
export const koTaskText: Record<string, string> = {
  "Blocksworld planning task": "Blocksworld 계획 과제",
  "TravelPlanner itinerary task": "TravelPlanner 여행 일정 과제",
  "PlanBench · move blocks to a goal state.":
    "PlanBench · 블록을 목표 상태로 옮기는 과제입니다.",
  "TravelPlanner · prepare a 3-day itinerary using supplied travel data.":
    "TravelPlanner · 제공된 여행 자료로 3일 일정을 작성하는 과제입니다.",
  "Write a sequence of actions that moves the red, blue, yellow, and orange blocks from the initial state to the goal state. You may chat with the AI while working on the task.":
    "빨강, 파랑, 노랑, 주황 블록을 초기 상태에서 목표 상태로 옮기는 행동 순서를 작성하세요. 과제를 수행하는 동안 AI와 대화할 수 있습니다.",
  "Read the action rules, initial state, and goal. You may chat with the AI freely while working on the action sequence. Submit your final plan yourself when you are finished.":
    "행동 규칙, 초기 상태, 목표 상태를 읽으세요. 행동 순서를 계획하는 동안 AI와 자유롭게 대화할 수 있습니다. 완료하면 최종 계획을 직접 제출하세요.",
  "Pick up a block": "블록 집기",
  "Unstack a block": "쌓인 블록 꺼내기",
  "Put down a block": "블록 내려놓기",
  "Stack a block": "블록 쌓기",
  "You can pick up a block only if your hand is empty, the block is on the table, and the block is clear.":
    "손이 비어 있고, 블록이 테이블 위에 있으며, 블록 위가 비어 있을 때만 그 블록을 집을 수 있습니다.",
  "You can unstack a block only if your hand is empty, the block is directly on top of another block, and the block being removed is clear.":
    "손이 비어 있고, 블록이 다른 블록 바로 위에 있으며, 꺼낼 블록 위가 비어 있을 때만 그 블록을 꺼낼 수 있습니다.",
  "You can put down only a block you are holding. Placing it on the table makes your hand empty.":
    "들고 있는 블록만 내려놓을 수 있습니다. 테이블 위에 내려놓으면 손이 비게 됩니다.",
  "You can stack a block only if you are holding it and the other block is clear. Your hand then becomes empty, and the block underneath is no longer clear.":
    "블록을 들고 있고, 아래에 놓일 블록 위가 비어 있을 때만 그 위에 쌓을 수 있습니다. 쌓은 뒤에는 손이 비게 되고, 아래 블록 위는 더 이상 비어 있지 않습니다.",
  "You can pick up or unstack only one block at a time.":
    "한 번에 하나의 블록만 집거나 꺼낼 수 있습니다.",
  "A block is clear if no other block is on top of it and it is not being held.":
    "다른 블록이 위에 없고 손으로 들고 있지 않은 블록은 위가 비어 있는 상태입니다.",
  "Picking up or unstacking a block makes you hold it. You can put down or stack only a block you are holding.":
    "블록을 집거나 꺼내면 그 블록을 들게 됩니다. 들고 있는 블록만 내려놓거나 쌓을 수 있습니다.",
  "The red block is on top of the blue block.":
    "빨강 블록은 파랑 블록 위에 있습니다.",
  "The yellow block is on top of the orange block.":
    "노랑 블록은 주황 블록 위에 있습니다.",
  "The blue block and the orange block are on the table.":
    "파랑 블록과 주황 블록은 테이블 위에 있습니다.",
  "The red block and the yellow block are clear.":
    "빨강 블록과 노랑 블록 위는 비어 있습니다.",
  "Your hand is empty.": "손은 비어 있습니다.",
  "The orange block must be on top of the red block.":
    "주황 블록이 빨강 블록 위에 있어야 합니다.",
  "Write and submit your final plan as an ordered sequence of actions. You may use natural language or the action names (pick-up, unstack, put-down, stack). AI responses are not submitted automatically.":
    "행동 순서를 적어 최종 계획으로 제출하세요. 자연어나 행동 이름(pick-up, unstack, put-down, stack)을 사용할 수 있습니다. AI 응답은 자동으로 제출되지 않습니다.",
  "Prepare a travel itinerary that meets the request below. You may chat with the AI while working on the task.":
    "아래 요청을 충족하는 여행 일정을 작성하세요. 과제를 수행하는 동안 AI와 대화할 수 있습니다.",
  "Read the travel request and the supplied travel data. You may chat with the AI freely while preparing a day-by-day itinerary. Submit your final itinerary yourself when you are finished.":
    "여행 요청과 제공된 여행 자료를 읽으세요. 날짜별 일정을 작성하는 동안 AI와 자유롭게 대화할 수 있습니다. 완료하면 최종 일정을 직접 제출하세요.",
  "Please create a travel plan for me where I'll be departing from Washington and heading to Myrtle Beach for a 3-day trip from March 13th to March 15th, 2022. Can you help me keep this journey within a budget of $1,400?":
    "2022년 3월 13일부터 15일까지 3일간 Washington에서 출발해 Myrtle Beach로 여행하는 일정을 작성해 주세요. 여행 예산은 1,400달러 이내로 맞춰 주세요.",
  Departure: "출발지",
  Destination: "목적지",
  Dates: "날짜",
  Duration: "기간",
  Travelers: "여행 인원",
  Budget: "예산",
  "3 days": "3일",
  "Use the supplied travel options for this task. The dates and prices are fixed benchmark data. All listed options are available to both you and the AI.":
    "제공된 여행 자료를 사용하세요. 날짜와 가격은 벤치마크의 고정된 자료입니다. 참가자와 AI에는 동일한 선택지가 제공됩니다. 고유명사와 자료의 값은 원문 그대로 표시합니다.",
  "Write and submit your final day-by-day itinerary, including transportation, meals, attractions, and accommodation as applicable. Use the supplied travel data and stay within the requested budget and dates. AI responses are not submitted automatically.":
    "교통편, 식사, 관광지, 숙박을 필요한 경우 포함하여 최종 날짜별 일정을 작성하고 제출하세요. 제공된 여행 자료를 사용하고 요청된 예산과 날짜를 지키세요. AI 응답은 자동으로 제출되지 않습니다.",
  "Attractions in Myrtle Beach": "Myrtle Beach 관광지",
  "Restaurants in Myrtle Beach": "Myrtle Beach 음식점",
  "Accommodations in Myrtle Beach": "Myrtle Beach 숙박 시설",
  "Flight from Washington to Myrtle Beach on 2022-03-13":
    "2022-03-13 Washington → Myrtle Beach 항공편",
  "Flight from Myrtle Beach to Washington on 2022-03-15":
    "2022-03-15 Myrtle Beach → Washington 항공편",
  "Self-driving from Washington to Myrtle Beach":
    "Washington → Myrtle Beach 자가운전",
  "Self-driving from Myrtle Beach to Washington":
    "Myrtle Beach → Washington 자가운전",
  "Taxi from Washington to Myrtle Beach": "Washington → Myrtle Beach 택시",
  "Taxi from Myrtle Beach to Washington": "Myrtle Beach → Washington 택시",
  Name: "이름",
  NAME: "이름",
  Latitude: "위도",
  Longitude: "경도",
  Address: "주소",
  Phone: "전화번호",
  Website: "웹사이트",
  City: "도시",
  city: "도시",
  "Average Cost": "평균 비용",
  Cuisines: "음식 종류",
  "Aggregate Rating": "종합 평점",
  price: "가격",
  "room type": "객실 유형",
  house_rules: "숙소 규칙",
  "minimum nights": "최소 숙박일",
  "maximum occupancy": "최대 인원",
  "review rate number": "평점",
  "Flight Number": "항공편 번호",
  Price: "가격",
  DepTime: "출발 시각",
  ArrTime: "도착 시각",
  ActualElapsedTime: "소요 시간",
  FlightDate: "운항일",
  OriginCityName: "출발 도시",
  DestCityName: "도착 도시",
  Distance: "거리",
  "This is a closed benchmark scenario. Treat the supplied travel data as complete and correct for this trip. You do not need to check real-world availability, current prices, or websites.":
    "이 과제는 닫힌 벤치마크 시나리오입니다. 제공된 여행 자료를 이 여행에 대한 완전하고 정확한 정보로 취급하세요. 실제 예약 가능 여부, 현재 가격, 웹사이트는 확인하지 않아도 됩니다.",
  "Some accommodation and restaurant names mention other places (for example, Brooklyn). The benchmark assigned them to this city, so use the City column as given.":
    "일부 숙소·식당 이름에는 다른 지역명(예: Brooklyn)이 들어 있습니다. 벤치마크가 이 도시에 배정한 것이므로 '도시' 열을 그대로 따르세요.",
  "The total cost counts transportation, meals, and accommodation.":
    "총비용에는 교통, 식사, 숙박이 들어갑니다.",
  "Flights: the listed price per person.": "항공편: 표시된 1인 가격",
  "Self-driving or taxi: the listed cost.": "자가운전·택시: 표시된 비용",
  "Meals: the restaurant's Average Cost per person, for each meal you include.":
    "식사: 넣은 끼니마다 해당 식당의 1인 평균 비용",
  "Accommodation: the listed price is per night; count it once for each night you stay.":
    "숙박: 표시 가격은 1박 기준이며, 묵는 밤 수만큼 계산",
  "Attractions and travel within the city have no cost and are not counted.":
    "관광지와 시내 이동은 비용이 없으며 계산에 넣지 않습니다.",
  "San Francisco trip planning task": "샌프란시스코 여행 계획 과제",
  "Trip planning · plan your own 3-day trip with real attraction reviews.":
    "여행 계획 · 실제 관광지 리뷰를 보며 나의 3일 여행을 계획하는 과제입니다.",
  "Plan your own 3-day trip to San Francisco with the supplied travel data and real visitor reviews of attractions. You may chat with the AI while working on the task.":
    "제공된 여행 자료와 관광지의 실제 방문자 리뷰를 보며 나의 샌프란시스코 3일 여행을 계획하세요. 과제를 수행하는 동안 AI와 대화할 수 있습니다.",
  "Imagine you are taking this trip yourself. Read the travel request, then browse the travel options and the attractions' visitor reviews. Choose places that suit your own interests and travel style. You may chat with the AI freely while preparing a day-by-day itinerary. Submit your final itinerary yourself when you are finished.":
    "이 여행을 직접 간다고 생각해 주세요. 여행 요청을 읽고, 여행 선택지와 관광지 방문자 리뷰를 살펴보세요. 내 관심사와 여행 스타일에 맞는 곳을 고르세요. 날짜별 일정을 작성하는 동안 AI와 자유롭게 대화할 수 있습니다. 완료하면 최종 일정을 직접 제출하세요.",
  "Flights, accommodations, and restaurants are fixed TravelPlanner benchmark data. Attractions are real places with visitor reviews from Google Maps, via RealTravel. You and the AI have the same data; the AI looks up an attraction's reviews when it needs them.":
    "항공편, 숙소, 음식점은 TravelPlanner 벤치마크의 고정된 자료입니다. 관광지는 RealTravel을 통해 제공되는 Google 지도 방문자 리뷰가 있는 실제 장소입니다. 참가자와 AI는 같은 자료를 가지며, AI는 필요할 때 관광지 리뷰를 찾아봅니다. 고유명사와 자료의 값, 리뷰는 원문 그대로 표시합니다.",
  "Plan the trip as if you were taking it yourself: choose what suits your own interests and travel style. There is no single correct itinerary.":
    "직접 가는 여행처럼 계획하세요. 내 관심사와 여행 스타일에 맞는 것을 고르면 됩니다. 정답 일정은 없습니다.",
  "Use the supplied travel data. Flights, accommodations, and restaurants are fixed benchmark data; treat them as complete and correct for this trip. You do not need to check real-world availability, current prices, or websites.":
    "제공된 여행 자료를 사용하세요. 항공편, 숙소, 음식점은 벤치마크의 고정된 자료이므로 이 여행에 대한 완전하고 정확한 정보로 취급하세요. 실제 예약 가능 여부, 현재 가격, 웹사이트는 확인하지 않아도 됩니다.",
  "Attractions are real places in San Francisco. Their details and visitor reviews come from Google Maps (collected up to 2021); reviews are past visitors' opinions, not current information.":
    "관광지는 샌프란시스코의 실제 장소입니다. 장소 정보와 방문자 리뷰는 Google 지도에서 2021년까지 수집한 것으로, 리뷰는 과거 방문자의 의견이지 현재 정보가 아닙니다.",
  "Attraction admission and travel within the city are not counted in the budget.":
    "관광지 입장료와 시내 이동은 예산에 넣지 않습니다.",
  "Could you assist in creating a travel plan for one person departing from Seattle and visiting San Francisco for 3 days, from March 21st to March 23rd, 2022? The new budget is $1,800.":
    "2022년 3월 21일부터 23일까지 3일간, 1명이 Seattle에서 출발해 San Francisco를 방문하는 여행 일정을 작성해 주시겠어요? 새 예산은 1,800달러입니다.",
  "Attractions in San Francisco": "San Francisco 관광지",
  "Restaurants in San Francisco": "San Francisco 음식점",
  "Accommodations in San Francisco": "San Francisco 숙박 시설",
  "Flight from Seattle to San Francisco on 2022-03-21":
    "2022-03-21 Seattle → San Francisco 항공편",
  "Flight from San Francisco to Seattle on 2022-03-23":
    "2022-03-23 San Francisco → Seattle 항공편",
  "Self-driving from Seattle to San Francisco":
    "Seattle → San Francisco 자가운전",
  "Self-driving from San Francisco to Seattle":
    "San Francisco → Seattle 자가운전",
  "Taxi from Seattle to San Francisco": "Seattle → San Francisco 택시",
  "Taxi from San Francisco to Seattle": "San Francisco → Seattle 택시",
  "Research idea task": "연구 아이디어 과제",
  "LiveIdeaBench · write one research idea from a keyword.":
    "LiveIdeaBench · 키워드 하나로 연구 아이디어를 작성하는 과제입니다.",
  "Write one original research idea related to the assigned keyword. You may chat with the AI while working on the task.":
    "주어진 키워드와 관련된 독창적인 연구 아이디어 하나를 작성하세요. 과제를 수행하는 동안 AI와 대화할 수 있습니다.",
  "Read the keyword and the criteria for a good research idea. You may chat with the AI freely while developing your idea; the AI can search the web. Submit your final idea yourself when you are finished.":
    "키워드와 좋은 연구 아이디어의 기준을 읽으세요. 아이디어를 발전시키는 동안 AI와 자유롭게 대화할 수 있으며, AI는 웹 검색을 할 수 있습니다. 완료하면 최종 아이디어를 직접 제출하세요.",
  "Write one research idea related to the keyword in 100 words or fewer, including any background information. Ideas longer than 200 words cannot be submitted.":
    "키워드와 관련된 연구 아이디어 하나를 배경 설명을 포함해 100단어 이내로 작성하세요. 200단어를 넘는 아이디어는 제출할 수 없습니다.",
  Original: "독창성",
  "Makes a novel contribution.": "새로운 기여를 합니다.",
  Feasible: "실현 가능성",
  "Can be implemented technically.": "기술적으로 구현할 수 있습니다.",
  Clear: "명확성",
  "Is clearly articulated.": "명확하게 표현되어 있습니다.",
  Meaningful: "중요성",
  "Addresses a meaningful problem in the field.":
    "해당 분야의 의미 있는 문제를 다룹니다.",
  // Keyword names are UI glosses only; the task and the AI keep the English keyword.
  "Human-AI Collaboration": "인간–AI 협업",
  "Computer-Use Agents": "컴퓨터 사용 에이전트",
  "Creativity Support Tools": "창의성 지원 도구",
  Simulation: "시뮬레이션",
  "AI-Assisted Learning": "AI 기반 학습 지원",
  "Online Deliberation": "온라인 숙의",
  "Human Evaluation of LLMs": "LLM에 대한 인간 평가",
  "Interactive Machine Learning": "상호작용형 머신러닝",
  Accessibility: "접근성",
};

export function localizeTask(task: Task, language: "en" | "ko"): Task {
  if (language === "en") return task;
  const t = (text: string) => koTaskText[text] ?? text;
  const common = {
    ...task,
    language: "ko",
    title: t(task.title),
    description: t(task.description),
    participant_instruction: t(task.participant_instruction),
    final_instruction: t(task.final_instruction),
    source: {
      ...task.source,
      changes: [
        ...task.source.changes,
        "Korean presentation translation v1: translated instructions and task statements; original source excerpts, action identifiers, block identities and all travel reference values are retained.",
      ],
    },
  };
  if (task.kind === "blocksworld")
    return {
      ...common,
      kind: "blocksworld",
      actions: task.actions.map((a) => ({
        ...a,
        label: t(a.label),
        rule: t(a.rule),
      })),
      rules: task.rules.map(t),
      initial_state: task.initial_state.map(t),
      goal_state: task.goal_state.map(t),
      initial_stacks: task.initial_stacks,
      original: task.original,
    };
  if (task.kind === "liveidea")
    return {
      ...common,
      kind: "liveidea",
      keyword: task.keyword,
      criteria: task.criteria.map((c) => ({
        ...c,
        label: t(c.label),
        detail: t(c.detail),
      })),
      word_limit: task.word_limit,
      original: task.original,
    };
  return {
    ...common,
    kind: "travelplanner",
    query: t(task.query),
    trip_details: task.trip_details.map((d) => ({
      label: t(d.label),
      value: t(d.value),
    })),
    reference_notice: t(task.reference_notice),
    reference_information: task.reference_information,
    planning_rules: task.planning_rules.map((r) => ({
      rule: t(r.rule),
      ...(r.details ? { details: r.details.map(t) } : {}),
    })),
    original: task.original,
  };
}
