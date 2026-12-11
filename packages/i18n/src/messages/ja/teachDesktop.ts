import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "このコンピューターで教える",
  "teachDesktop.namePlaceholder": "ワークフロー名を入力",
  "teachDesktop.start": "記録を開始",
  "teachDesktop.stop": "停止して保存",
  "teachDesktop.cancel": "キャンセル",
  "teachDesktop.tryAgain": "再試行",
  "teachDesktop.recording": "記録中：{count} ステップ",
  "teachDesktop.saved": "{count} ステップを保存しました。メッセージ入力欄にリクエストが入っています。",
  "teachDesktop.tooShort": "保存する内容がありません。先にアプリで作業を行ってください。",
  "teachDesktop.secretNote": "入力されたテキストは保存されません。パスワード欄の内容は伏せられます。",
  "teachDesktop.denied":
    "システム設定 > プライバシーとセキュリティ > アクセシビリティで Dani を許可してから、もう一度お試しください。",
  "teachDesktop.unsupported": "クリックやキーボード入力の記録は Mac アプリでのみ利用できます。",
  "teachDesktop.error": "記録できませんでした。もう一度お試しください。",
  "teachDesktop.request":
    "先ほど教えたワークフローから「{name}」というスキルを作成してください。list_taught_workflows を使い、次にワークフローの ID を指定して draft_workflow_skill を使ってください。 (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
