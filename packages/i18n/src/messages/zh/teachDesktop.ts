import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "在这台电脑上演示",
  "teachDesktop.namePlaceholder": "为此工作流命名",
  "teachDesktop.start": "开始录制",
  "teachDesktop.stop": "停止并保存",
  "teachDesktop.cancel": "取消",
  "teachDesktop.tryAgain": "重试",
  "teachDesktop.recording": "正在录制：{count} 个步骤",
  "teachDesktop.saved": "已保存 {count} 个步骤。请求已填入消息输入框。",
  "teachDesktop.tooShort": "没有可保存的内容。请先在应用中完成任务。",
  "teachDesktop.secretNote": "键入的文本不会保存，密码字段会被遮盖。",
  "teachDesktop.denied": "在“系统设置 > 隐私与安全性 > 辅助功能”中授权 Dani，然后重试。",
  "teachDesktop.unsupported": "只有 Mac 应用支持录制点击和键入操作。",
  "teachDesktop.error": "无法录制。请重试。",
  "teachDesktop.request":
    "根据我刚演示的工作流创建名为“{name}”的技能。先使用 list_taught_workflows，再用该工作流的 ID 调用 draft_workflow_skill。 (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
