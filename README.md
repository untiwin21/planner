# Planr

남은 시간을 기준으로 오늘을 설계하는 플래너입니다. 고정 일정과 유동 작업을 분리하고, 실제로 쓸 수 있는 시간과 과부하 여부를 한 화면에서 보여줍니다.

## 주요 기능

- 오늘의 활동 시간과 고정 일정을 반영한 남은 시간 계산
- 유동 작업의 예상 소요 시간, 선택적 시작 시간 배치, 과부하 경고
- 카테고리별 색상과 오늘의 Top 3
- 주간 플래너, 단기 목표, 루틴, 회고와 기록
- Supabase 로그인 기반 다중 디바이스 동기화
- 작업 삭제 tombstone과 최신 수정 시각 병합으로 오래된 기기의 데이터 부활 방지
- Supabase가 없는 로컬 환경에서는 브라우저 저장소로 동작

## 일정 카드의 의미 (모든 AI 비서 채팅 공통)

목표·계획 화면은 한국시간 이번 주 월요일부터 4주차 일요일까지의 카드가 먼저, 이번 주 요약이 아래에 표시됩니다. 카드 본문에는 이름과 날짜만 표시하며 유형은 색깔로 구분합니다.

| 유형 | 의미 | 색상 | 저장 |
| --- | --- | --- | --- |
| Public | 수업·시험·면접·회의처럼 공식적으로 정해진 일정 | 초록~연두 | `category_id=schedule`, `schedule_details.visibility=public` |
| Private | 개인이 계획한 활동·약속·계획 | 하늘~파랑 | `category_id=schedule`, `schedule_details.visibility=private` |
| 데드라인 | 과제 제출·단기계획 등 **이 기한까지 완료할 일** | 빨강 | `category_id=deadline`, 선택 마감 시각은 `schedule_details.due_time` |

- 데드라인은 60분짜리 일정이 아닙니다. `fixed=false`이며 시작/종료/예상시간을 배정하거나 타임라인 용량·일정 겹침에 포함하지 않습니다. 준비 작업은 별도 할 일로 관리합니다.
- 단기계획(`ShortGoal`)은 기존 기간을 보존합니다. 카드 상세에서 데드라인으로 지정하면 종료일(`date_to`)을 마감일로 표시합니다. 이 유형은 `categories`의 `__schedule_details__` 항목에 `details.kind=deadline`으로 저장합니다.
- 공식 과제도 **제출 기한**이면 데드라인입니다. 공식/개인 분류보다 마감의 의미가 우선합니다. 10시부터 11시까지 시험은 Public, 23:59까지 과제 제출은 데드라인입니다. 시각이 없는 마감은 날짜만 저장하고 임의로 23:59를 만들지 않습니다.
- Public/Private은 일정 성격이며 파일 공개·공유 권한을 바꾸지 않습니다.
- 응시 완료와 합격은 다릅니다. 조건부 면접은 합격 통지와 개인별 안내 확인 전까지 확정 일정으로 만들지 않습니다.
- AI는 실제 `planner_read`를 먼저 호출하고 응답의 `schedule_card_policy`와 저장 도구 스키마를 확인합니다. 수정 시 최신 `expected_updated_at`을 사용하고 저장 후 재조회합니다.
- 사용자 회고 Keep·Problem·Try는 ChatGPT 피드백 바로 아래에 위치합니다.

## 스택
- **Next.js 15** + **React 19** + **TypeScript**
- **Tailwind CSS v4**
- **Supabase** (DB / Auth / 기기 간 동기화)
- **Vercel** 배포

## 전송량과 비서 조회 (2026-10-12)

- Supabase Egress와 Vercel Fast Origin Transfer/Active CPU는 GPT 토큰과 별개의 사용량입니다. 이 저장소는 OpenAI 모델을 직접 호출하지 않고, 외부 비서가 인증된 Planner 도구를 호출합니다.
- `planner_read`는 요청 기간의 일일 기록·루틴 기록, 해당 기간과 날짜 미정 일정 카드만 반환합니다. 기간 밖 선행 일정은 `schedule_card_dependencies`에 담아 과거 불합격의 전파를 보존합니다. 다른 기간은 `from`/`to`로 명시해서 조회하세요.
- 할 일의 수정 이력은 기본 응답에서 제외하며, 필요한 경우 `include_history: true`로 조회합니다. 원본 이력·삭제 기록은 삭제하지 않습니다.
- 충돌 검사는 일지·피드백 대신 일정 데이터만 읽고, 데드라인·완료 항목처럼 시간을 차지하지 않는 저장은 검사를 위한 조회를 생략합니다. 과거부터 여러 날 이어지는 일정도 확인합니다.
- 구형 `tasks` 테이블은 내장 할 일이 없는 레코드에만 조회합니다. 일반 편집의 중복 구형 쓰기와 초기 진단 조회를 없앴으며, 동일 조회가 동시에 발생하면 진행 중인 요청만 공유합니다. 완료된 응답을 캐시하지 않습니다.
- 같은 날의 연속 저장은 순서대로 처리하고 대기 중인 수정은 최신 상태로 합칩니다. 서버와 동일한 상태는 Vercel 저장 API를 다시 호출하지 않습니다. 최초 불러오기를 완료한 날에는 포커스 복귀로 전체 조회를 다시 하지 않습니다. 실패한 갱신은 다음 포커스에서 최소 1분 간격으로 재시도합니다.
- 전체 웹 화면의 최초 동기화는 기존 기록을 유지하기 위해 전체 데이터를 읽습니다. 비서의 충돌·선행 일정 확인도 과거 일정 데이터와 목표를 일부 읽으므로, 사용량이 0이 되거나 무료 한도 내에 머문다고 보장하지는 않습니다. 별도 DB 마이그레이션은 필요 없습니다.

검증: `node --test tests/*.test.cjs`, `npm run build`.
과거 일지 200개가 포함된 테스트 데이터에서 비서 조회 DB 전송량은 4,057,645 → 39,654바이트였습니다. 실제 절감률은 저장된 데이터와 호출 패턴에 따라 다릅니다. 이미 누적된 월간 사용량은 코드 배포로 초기화되지 않습니다.

## 로컬 실행

```bash
npm install
cp .env.example .env.local
# .env.local에 Supabase 키 입력 (없으면 브라우저 로컬 모드)
npm run dev
```

## 구조

```
src/
├── app/
│   ├── globals.css     디자인 토큰
│   ├── layout.tsx
│   └── page.tsx        메인 페이지 (전체 조율)
├── components/
│   ├── ui/             공통 컴포넌트 (Card, Badge, Checkbox, Input...)
│   ├── today/          남은 시간, 타임라인, 작업 배치
│   ├── weekly/         DayCard, DayDetail
│   ├── goals/          GoalCard, GoalDetail
│   └── routine/        RoutineSidebar
├── hooks/
│   └── usePlanrStore.ts  로컬 캐시 + Supabase 동기화 상태관리
├── lib/
│   ├── dates.ts        날짜 유틸
│   ├── plannerTime.ts  가용 시간 계산
│   └── supabase.ts     Supabase 클라이언트
└── types/
    └── index.ts        TypeScript 타입
```

## Vercel 배포

```bash
npm i -g vercel
vercel
```

## Supabase 설정

1. [supabase.com](https://supabase.com) 에서 프로젝트 생성
2. `.env.local`에 URL과 ANON_KEY 입력
3. `supabase/schema.sql`을 SQL Editor에서 실행

동기화 데이터의 서버 레코드가 기준이며, 브라우저 저장소는 오프라인 캐시로 사용됩니다. 카테고리·Top 3·주간 문장·주간 기록도 같은 계정의 기기 사이에서 동기화됩니다.

## ChatGPT 일정·피드백 연동

오늘과 주간 일정을 **플래너** 화면에서 함께 확인합니다. 주간 카드는 일정·데드라인,
수면·컨디션·집중력·달성률만 표시하며, 목표·월간 계획은 별도 화면에 유지합니다.

로그인된 페이지는 WebMCP 도구를 노출합니다. ChatGPT의 브라우저에서 운영 사이트를
열고 최초 1회 Google 로그인을 마치면, 대화에서 다음 도구로 실제 계정 데이터를 관리할 수 있습니다.
별도 API 키나 관리자 권한은 필요하지 않습니다. 일반 브라우저의 로그인은 ChatGPT 브라우저와
공유되지 않습니다. 로그인 만료 시 다시 연결해야 합니다. 닫힌 브라우저에서 자동 실행되는 작업은 없습니다.

- `planner_read`: 기간별 일정·데드라인·할 일·삭제 기록·카테고리·목표·루틴·일일 기록 조회
- `planner_save_task`: 등록/수정/완료 처리, 최신 수정 시각 확인, 겹치는 일정 기본 차단
- `planner_delete_task` / `planner_restore_task`: 복원 가능한 삭제와 복원
- `planner_save_feedback`: ChatGPT 피드백 저장 (기존 자비스 기록과 독립)

시간은 `Asia/Seoul`, 날짜는 `YYYY-MM-DD`, 시간은 `HH:mm`입니다.
종료 시각이 시작보다 이르면 다음 날 종료로 처리합니다. 종료 시간이 미정이면
시간을 추측하지 않고 저장하되, 충돌 판정이 불완전하다고 안내합니다.
데드라인은 실행 시간을 차지하는 일정과 구분합니다. 수정/삭제에는 조회한
`expected_updated_at`을 전달해야 합니다. 날짜 이동은 목적 날짜에 새 ID로 등록하고
저장 성공을 확인한 다음 원본을 삭제합니다. 두 저장이 완료됐는지 각각 확인합니다.
새 ID는 재시도 때 그대로 유지해서 중복 등록을 방지합니다.

WebMCP가 없는 브라우저에서는 화면 상단 **ChatGPT 연동 → 연동 명령**의 JSON 입력으로
동일한 동작을 수행할 수 있습니다. 실행 결과는 서버 저장을 확인한 뒤에만 `saved: true`를 반환합니다.
Supabase의 기존 사용자별 RLS를 그대로 적용하며, JSON 스냅샷 비교와 최신 수정 시각 병합으로
다른 기기·AI의 변경을 덮어쓰지 않도록 처리합니다.

자동 피드백은 Vercel Cron의 `/api/cron/feedback`에서 실행합니다. `vercel.json`은 13:00 UTC
(한국시간 22:00)로 설정하며, Hobby 요금제에서는 22:00~22:59 사이에 실행될 수 있습니다.
PC·Codex·브라우저 로그인과 관계없이 서버가 지정 계정의 당일 기록을 읽고 생성·저장·재조회합니다.

Production 환경 변수에 기존 Supabase 설정과 `PLANNER_ASSISTANT_USER_ID` 외에 다음 설정이 필요합니다.
- `OPENAI_API_KEY`: OpenAI API 생성용 키. ChatGPT 구독과 별도의 API 사용량이 발생합니다.
- `CRON_SECRET`: 비밀번호 관리자로 생성한 32자 이상의 임의 비밀 문자열. Vercel이 예약 요청에 자동으로 첨부합니다.
- `PLANNER_FEEDBACK_MODEL`: 선택 사항. 기본값 `gpt-4.1-mini`.

키는 Vercel의 보안 환경 변수 입력란에 직접 저장하고 재배포합니다. 채팅·URL·커밋에 넣지 않습니다.
키가 없으면 503, 인증 실패는 401로 차단하며 데이터 조회·AI 호출을 하지 않습니다.
하루 한 번만 생성 시도하며 Supabase `weekly_reviews`의 예약 키 `__daily_feedback_job__`에
작은 실행 상태를 보관하여 동시 호출·불확실한 타임아웃 후의 중복 과금을 막습니다. 실패를 자동 재시도하지 않습니다.
입력 45,000자·출력 1,800토큰·AI 대기 45초로 제한하며 이전 피드백·수정 이력은 모델에 보내지 않습니다.
당일 기록이 없으면 생성하지 않습니다. 동시 피드백 수정은 덮어쓰지 않고 실패 처리합니다.

메일·Google Calendar 모니터링은 ChatGPT 웹에서 매일 00:00에 한 번 실행하도록 등록했습니다.
기존 로컬 예약 및 인증이 없어 조회에 실패한 ChatGPT 클라우드 피드백 예약은 중지했습니다.
ChatGPT 클라우드의 Planner 조회는 별도 인증이 필요하며 아직 연결 검증되지 않았습니다.
예약 등록이나 코드 배포만으로 실제 자동 생성·저장이 검증된 것으로 보고하지 않습니다.
피드백 요청 버튼은 추가하지 않으며 대화에서 명시적으로 추가 요청할 수도 있습니다.
예전 자비스 자동화 자체는 이 저장소에 없으므로
외부 자비스 실행기는 이 변경으로 중단되지 않습니다. 새 ChatGPT 피드백은 별도 필드에
저장되어 이후 자비스 기록에 덮어써지지 않습니다.

검증: `node tests/plannerAssistant.test.cjs` 및 `npm run build`.


## 브라우저 없는 비서 연결 (서버 API)

`POST /api/assistant`는 Google 로그인이나 열린 브라우저 없이 위와 같은 도구를 실행한다.
기본 상태는 비활성(503)이며, 인증되지 않은 요청은 401이다. 계정 ID는 서버 설정에서만
선택되며 요청의 `user_id`/SQL/임의 도구/임의 입력 필드는 거부한다. 원본 서비스 키와
비서 토큰은 브라우저, 저장소, 채팅, URL, 로그에 넣지 않는다.

운영 Vercel 프로젝트에 다음 **서버 전용 / Production 전용** 환경변수를 설정하고 재배포한다.

- `SUPABASE_SERVICE_ROLE_KEY`: 해당 Planner Supabase 프로젝트의 서버 서비스 키.
  서버 내부에서만 사용한다. 이 키 자체는 관리자 권한이므로 클라이언트에 전달하지 않는다.
- `PLANNER_ASSISTANT_USER_ID`: Supabase Authentication에서 확인한 Planner 소유자 계정
  `twws137701@gmail.com`의 UUID. 계정이 다르면 설정하지 않는다.
- `PLANNER_ASSISTANT_TOKEN_SHA256`: 별도 생성한 32바이트 이상 무작위 base64url 비서 토큰의
  SHA-256 (64자리 hex). 서버는 원본 토큰 대신 해시만 저장한다.

원본 토큰은 실행기의 보안 비밀 저장소에 `PLANNER_ASSISTANT_TOKEN`으로 보관한다.
다른 대화와 자동 브리핑 실행기도 이 보안 설정에 접근할 수 있도록 별도로 연결해야 한다.
코드 배포만으로 ChatGPT에 새로운 커넥터나 자격증명이 자동으로 설치되지는 않는다.
토큰 폐기는 Vercel에서 해시를 제거하거나 교체한 후 재배포하는 방식이다.

인증된 `GET /api/assistant`는 도구 목록과 준비 상태를 반환한다. 실제 데이터 연결 확인에는
`planner_read`를 반드시 사용한다. 준비 상태만으로 DB 저장 성공을 판단하지 않는다.
명령 본문은 `{ "tool": "planner_read", "input": { "from": "2026-10-05", "to": "2026-10-05" } }`
형식이다. `scripts/planner-assistant.mjs`는 stdin의 JSON 명령을 같은 API로 실행하며 토큰은
환경변수에서만 받는다. HTTP 성공 및 `saved: true`를 확인하고 다시 조회하여 검증한다.
수정·삭제에는 기존과 같은 `expected_updated_at`을 사용한다. 새 항목 재시도에는 같은 ID를 쓴다.

인증 경계 검사: `node tests/assistantApi.test.cjs`. 기존 저장 로직 검사:
`node tests/plannerAssistant.test.cjs`. 배포 전 `npm run build`.


## 조건부 채용 일정과 날짜 미정 카드 (2026-10-08)

- 채용 대상을 조사할 때 Notion 2026/2026 하반기 취업 준비/서류 DB에서 진행상황이 서류 불합격, 서류, 공란인 회사는 제외한다. 이번 대상: 포스코, 두산에너빌리티, LG전자, LIG넥스원, LG CNS, LS엠트론. 각 카드 상세의 Notion 원문과 공식 안내를 우선 확인한다.
- 확정 시험/면접은 Task, 제출 마감은 deadline. 공지된 월/주/기간은 planner_add_schedule_card의 timing=window, 원문 표현은 date_label에 저장한다. 개인 면접일은 추정하지 않는다.
- 발표 전 후속 전형/마감은 timing=undated로 date_from/date_to 없이 등록한다. DB 내부 날짜는 스키마 호환용이며 실제 일정이 아니다. 미정/기간 카드는 일반 목표와 오늘 할 일, 주간 통계에서 분리한다.
- 각 회사 단계는 dependencies=[{id:선행카드ID,requirement:passed}]로 연결한다. 포스코는 PAT I/PAT II 모두 충족해야 한다. 출석/응시 완료는 합격이 아니다.
- planner_read.schedule_cards의 discardedBy는 불합격이 전파된 원본 카드 ID다. 결과 failed를 저장하면 모든 후속 단계가 재귀적으로 일정에서 제외되고 폐기 기록에 보관된다. 결과 정정은 복구한다. 미확인/누락된 선행 일정은 임의로 불합격 처리하지 않는다.
- Task 결과는 planner_save_task와 expected_updated_at, 기간/미정 카드 결과는 planner_set_card_result와 최신 goals.categories를 expected_categories로 사용한다. 채팅에서 불합격을 알려주면 해당 단계 결과를 먼저 저장하고 이후 전형의 제외 여부를 실제 다시 조회한다.
- Notion과 Planner의 지속 자동 감시는 별도로 구성한 경우에만 동작한다. 노션의 상태가 바뀌었다는 확인 없이 탈락을 추정하거나 지속 감시 중이라고 말하지 않는다.

- 주차는 월~일입니다. `timing=window`는 4주 범위와 겹치는 예정 기간만 하단 일정 미정 영역에 `date_label`과 함께 표시합니다. `timing=undated`처럼 기간 근거가 없으면 임의 날짜로 포함하지 않습니다. 4주 이후 항목은 화면에서 제외하되 기록은 보존합니다.

- 목표·계획 일정 카드에서만 오늘 이전에 끝난 일정과 예정 기간을 숨깁니다. 오늘까지 이어지는 기간은 표시합니다. 플래너 주간 카드·저장 기록·선행 조건 조회는 그대로 보존합니다.

- 카드 상세는 일반 일정 중심으로 원문·안내 링크까지 표시합니다. 채용 결과·선행 조건·후속 전형은 비서 메타데이터로 보존하며 화면에는 표시하지 않습니다. 주차 제목은 `10월 3주차` 형태입니다. 월 경계 주는 목요일이 속한 월을 기준으로 합니다.


## 반복 수업의 화면별 표시 예외

- 사용자가 일부 반복 수업/출석체크를 목표·계획 카드에서만 제외하도록 요청하면 해당 Task의 schedule_details.hide_from_goal_cards=true를 저장한다. 원본 Task는 삭제하거나 일반 할 일로 바꾸지 않는다. important=true를 함께 저장하여 플래너 주간 카드에 표시하고 시간형 수업은 타임라인을 점유한다. 출석체크는 deadline/due_time으로 저장하며 시간 구간을 점유하지 않는다.
- 숨김 값은 일괄 수업 제목 필터가 아닌 항목별 예외다. 시험·과제·채용 등 다른 카드는 그대로 표시한다. 기간 한정 반복은 지정 기간 내 날짜별 Task로 저장하고 기간 밖에는 생성하지 않는다.

- 시각이 있는 deadline은 일일 타임라인 PLAN에 빨간 마감점으로 표시한다. 같은 시각의 마감은 묶어 표시하며 활동시간·일정 충돌·잔여시간 계산에는 포함하지 않는다.

## 폐기와 실제 시간 기록

폐기는 남은 계획만 중단합니다. 실제 시각·세션·누적 시간·진행량은 보존하며, 폐기 취소도 같은 기록을 유지합니다. 폐기 항목은 계획·달성률에서 제외하지만 실제 타임라인, 시간 표시, 주간 집중시간과 내보내기에는 이미 수행한 시간을 포함합니다.

구버전 폐기로 시간이 사라진 항목은 인증된 `planner_recover_discarded_time`으로 복구할 수 있습니다. 최신 `expected_updated_at`과 기존 CAS를 적용하며, 수정 이력에서 세션 구간을 확정할 수 있을 때만 복구합니다. 현재 기록·삭제 상태는 덮어쓰지 않습니다. 세션 ID와 source는 복구용 값으로 재생성되며 원본 출처를 주장하지 않습니다.

## Vision Plan 할 일 연결

`/vision-task-connect`는 로그인한 플래너 소유자가 Vision Board의 할 일 전용 연결을 허용하는 화면이다. `/api/vision-tasks`는 지정 소유자만 연결하고, 해제 전까지 유지되는 토큰의 해시만 weekly_reviews에 보관한다. 허용 Origin은 운영 Planner와 Vision Board로 고정한다. 일반 일정·일지는 반환하지 않고 `vision-plan:` 네임스페이스의 할 일만 읽고 수정한다. 새 항목은 기존 Task 카테고리에 시간·소요시간 없이 저장한다. 제목·날짜·완료 상태·기준일만 전달하며 Vision의 목표 달성 기준은 보내지 않는다.

날짜 이동은 목적지 저장 확인 후 원본을 tombstone으로 보존한다. 동일 요청의 재시도는 같은 ID/변경 ID를 재사용한다. 저장은 기존 `planner_compare_and_swap_day` RPC를 사용하며 기존 meta·다른 Task를 보존한다. 동시 수정이나 일부 이동 저장은 409로 보고하며 성공으로 처리하지 않는다. 클라이언트는 저장 응답 이후 재조회로 확인한다. 연결 해제는 해당 연결 토큰만 폐기하고 일정은 삭제하지 않는다.

관련 검증: `node tests/visionTaskSync.test.cjs`, `node tests/plannerAssistant.test.cjs`, `node tests/assistantApi.test.cjs`, `npm run build`.


## Vision Plan 전체 문서 저장

`/api/vision-tasks`는 기존 owner 전용 capability 인증 뒤 `plan-read` / `plan-write`를 제공한다. 임의 user_id나 저장 키를 받지 않고 `__vision_plan_document_v1__` 한 행만 읽고 쓴다. 목표/달성 기준/월별·주간 계획/초안/세부 할 일을 계정에 저장하며, 기존 Task 동기화와 분리한다. 개인 일지와 일반 일정은 이 연동에서 반환하지 않는다.

문서는 `src/lib/visionPlanMetrics.cjs`로 검증한다. 이 파일은 Vision Board의 `dist/plan-metrics.js`와 같은 버전을 유지해야 한다. HTTP 요청은 2.2MB로 제한한다. `expectedRevision`과 UUID `requestId`를 사용하며 신규 행의 유일 키와 기존 행의 revision 접두어 조건부 UPDATE로 동시 쓰기를 차단한다. 이전 문서는 서버에 한 세대 보관한다. 큰 문서 자체를 비교 URL에 포함하지 않는다. 충돌은 409, 재시도는 같은 requestId로 멱등 처리한다.

추가 검사: `node tests/visionPlanStore.test.cjs` 및 `node tests/visionTaskSync.test.cjs`. 기존 `plannerAssistant.test.cjs`, `assistantApi.test.cjs`, `npm run build`도 실행한다.

## 개인 도구

PC의 Planner 헤더에서 **개인 도구**를 엽니다. 가계부는 이 브라우저에서만 저장합니다. 백업은 JSON 파일이며, 가져올 때 같은 ID의 현재 기록을 우선합니다.

Chrome 활동과 YouTube 제한은 독립적으로 켤 수 있습니다. 대상 프로필의 `chrome://extensions`에서 개발자 모드를 켜고 `tools/personal/chrome`을 압축해제된 확장으로 로드합니다. 확장 설정에서 원하는 기능을 선택합니다. 주간 계획의 마지막 날짜는 한국시간 기준으로 포함됩니다. 채널 ID 또는 확인한 영상·주제 목록을 직접 입력합니다. `subscription-seed.json`의 표시명은 채널 ID 확인용 참고 자료입니다.

Chrome 상세 기록은 프로필에 최대 7일간 저장됩니다. 내보낸 요약에는 도메인과 시간만 포함됩니다. 이 파일을 개인 도구에서 가져오면 날짜별 타임라인에 표시합니다. Windows 전경 앱을 수집하려면 사용자 세션에서 다음 스크립트를 실행합니다.

~~~powershell
.\tools\personal\windows-activity.ps1 -DataDirectory "$env:LOCALAPPDATA\PlanrActivity"
.\tools\personal\windows-activity.ps1 -DataDirectory "$env:LOCALAPPDATA\PlanrActivity" -Export "$env:USERPROFILE\Downloads\planr-windows.json"
~~~

Idea Lab은 Planner와 워커를 같은 기기에서 실행합니다. 두 프로세스에 같은 전용 `PLANR_IDEAS_DIR`을 지정합니다. Next.js는 루프백에만 바인딩합니다. 운영 환경의 계정 인증값을 사용하지 않아도 로컬 기능을 실행할 수 있습니다.

~~~powershell
$env:PLANR_IDEAS_DIR = "$env:LOCALAPPDATA\PlanrIdeas"
npm run dev -- --hostname 127.0.0.1
~~~

~~~powershell
$env:PLANR_IDEAS_DIR = "$env:LOCALAPPDATA\PlanrIdeas"
node tools/personal/idea-worker.mjs
~~~

로컬 Ollama 모델을 설치한 경우 워커에서 `PLANR_IDEAS_OLLAMA_MODEL`에 모델 이름을 지정하면 한국어 분석을 생성합니다. 모델 설정이 비어 있으면 기본 실험 양식을 채웁니다. 미리보기는 입력을 이스케이프한 HTML 체크리스트입니다. 결과 새로고침으로 상태를 확인하고, 날짜별 작업물이 필요 없어지면 목록에서 삭제합니다.

기존 Task 분류의 등본·초본, 전입신고, 여권 발급은 정부24 확인 자료를 할 일 아래에서 바로 보여줍니다. 해당 자료 범위 밖의 항목은 확인 필요 상태로 표시합니다.

### Chrome 자동 동기화와 기기 활동 피드백

Chrome 확장 프로그램 0.2.0을 다시 로드한 후 확장 옵션에서 **이 프로필의 활동 기록**과 **Planner와 자동 동기화**를 켭니다. 로그인 상태에서 운영 Planner를 열면 하루 한 번 동기화합니다. 개인 도구의 **Chrome 동기화** 버튼으로 즉시 다시 요청할 수 있습니다. Chrome이 닫혀 있거나 Planner를 열지 않았다면 다음 방문에서 지난 7일의 관측 구간을 가져옵니다.

Planner 화면은 이 브라우저의 도메인별 구간을 표시합니다. 서버에는 익명 기기 식별자, 날짜, 분별 유휴·활동 여부만 저장합니다. 시간대별 활동은 기기가 겹친 분을 한 번만 계산하고 한국시간 22시 피드백에 합류합니다. 수집이 끝나기 전이나 동기화가 오후에 이뤄지지 않은 경우 일부 시간만 관측될 수 있습니다. Windows 파일은 개인 도구에서 가져올 수 있습니다.

일반 Task 웹 조사에는 기존 OpenAI 키와 선택 스위치 `PLANNER_ENABLE_WEB_RESEARCH=1`이 필요합니다. 검색 비용이 발생할 수 있습니다. 기능을 켜면 등록된 Task 제목을 계정 고정 API의 조회 결과에서 읽어 하루에 최대 4번 조사합니다. 22시 작업에서도 미조사 항목을 1개 선택합니다. Task에서 비서 조사 영역을 펼치면 확인되는 출처와 결과를 보여주며, 신청·연락 등 외부 작업은 실행하지 않습니다.

### 일정 탭과 읽기 전용 메일 연동

Planner의 **일정** 탭(모바일·데스크톱)은 기존과 동일한 일정·데드라인 원본을 보여준다.
목표·계획의 일정 카드는 그대로 남는다. 비서가 추가한 새 일정은 카드 상세에서
`받은 메일` 또는 `사용자 요청`으로 표시된다. 원문 링크는 상세에서 열린다.

기존 계정 고정 `POST /api/assistant` → `planner_save_task`를 사용한다.
새 항목은 `task_id` 대신 다음 `intake`를 사용하면 같은 원문에 대한 재시도가 안전하다.

```json
{
  "tool": "planner_save_task",
  "input": {
    "date": "2026-12-10",
    "kind": "schedule",
    "text": "연습 면접",
    "start_time": "10:30",
    "intake": {
      "kind": "mail",
      "account_key": "career-mailbox",
      "record_key": "mock-message-01",
      "item_key": "interview"
    },
    "schedule_details": {
      "timing": "exact",
      "visibility": "public",
      "source_url": "https://mail.google.com/mail/u/0/#all/mock-message-01"
    }
  }
}
```

- 메일함의 안정적인 별칭과 메시지 ID를 고정한다. 한 메시지에 2개 이상이면 원문에서 구분되는 유형·순서로 서로 다른 안정적인 `item_key`를 부여한다. 다른 메일의 재안내·정정·전달본은 새 메시지 ID일 수 있으므로 먼저 `planner_read`와 원문을 비교한다. 같은 날짜의 메시지별 재시도는 CAS로 중복을 막는다. 날짜가 다른 재시도는 선행 조회로 검토 대상으로 돌리지만, 다른 날짜로 동시에 새 레코드를 만드는 경우까지 DB 전역 고유키로 잠그지는 않는다. 발행 워커는 원문별로 직렬화한다.
- 사용자가 알려준 일정은 `intake.kind=user`와 사용자 요청의 안정적인 ID를 사용하고 `account_key`는 생략한다. 원문 링크는 선택 사항이다. 날짜 미정/기간 공지는 기존 `planner_add_schedule_card`로 처리한다.
- 날짜/제목/종류/시각이 달라졌거나 이전 기록이 삭제되었다면 `review_required`를 반환한다. 항목을 찾아 최신 `expected_updated_at`과 함께 기존 수정 경로로 처리하고, 명시적으로 허용되지 않은 일정 겹침은 자동 승인하지 않는다. 변경 없는 재시도는 `existing: true`로 응답한다.
- 기한은 `kind=deadline` 및 선택적인 `schedule_details.due_time`으로 저장한다. 근거 없는 종료 시간은 비운다. 일정이 저장된 후 기간을 좁혀 다시 조회한다.
- 메일 본문 전체, 첨부 원본, 계정별 토큰, 개인식별자는 일정에 복사하지 않는다. 필요한 일정·준비 사항을 요약하고, 받기/조회만 한다. 이 연동은 메일을 발송하거나 답장하거나 메일함을 수정하는 기능을 제공하지 않는다.
