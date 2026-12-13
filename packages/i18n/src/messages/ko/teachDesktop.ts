import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "이 컴퓨터에서 가르치기",
  "teachDesktop.namePlaceholder": "워크플로 이름",
  "teachDesktop.start": "기록 시작",
  "teachDesktop.stop": "중지 후 저장",
  "teachDesktop.cancel": "취소",
  "teachDesktop.tryAgain": "다시 시도",
  "teachDesktop.recording": "기록 중 · {count}단계",
  "teachDesktop.saved": "{count}단계를 저장했어요. 요청은 메시지 입력란에 있어요.",
  "teachDesktop.tooShort": "저장할 내용이 없어요. 먼저 앱에서 작업을 수행해 주세요.",
  "teachDesktop.secretNote": "입력한 텍스트는 저장되지 않아요. 비밀번호 입력란은 가려져요.",
  "teachDesktop.denied": "시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 Dani를 허용한 뒤 다시 시도해 주세요.",
  "teachDesktop.unsupported": "클릭과 키보드 입력은 Mac 앱에서만 기록할 수 있어요.",
  "teachDesktop.error": "기록할 수 없었어요. 다시 시도해 주세요.",
  "teachDesktop.request":
    "방금 가르친 워크플로로 이름이 ‘{name}’인 스킬을 만들어 주세요. list_taught_workflows를 사용한 다음 워크플로 ID로 draft_workflow_skill을 사용해 주세요. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
