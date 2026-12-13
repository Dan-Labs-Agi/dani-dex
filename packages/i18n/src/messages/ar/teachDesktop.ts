import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "التعليم على هذا الحاسوب",
  "teachDesktop.namePlaceholder": "تسمية سير العمل",
  "teachDesktop.start": "بدء التسجيل",
  "teachDesktop.stop": "إيقاف وحفظ",
  "teachDesktop.cancel": "إلغاء",
  "teachDesktop.tryAgain": "إعادة المحاولة",
  "teachDesktop.recording": "جارٍ التسجيل. عدد الخطوات: {count}",
  "teachDesktop.saved": "عدد الخطوات المحفوظة: {count}. الطلب في مربع رسالتك.",
  "teachDesktop.tooShort": "لا شيء لحفظه. نفّذ المهمة في تطبيقاتك أولًا.",
  "teachDesktop.secretNote": "لا يُحفظ النص المكتوب أبدًا. تُحجب حقول كلمات المرور.",
  "teachDesktop.denied": "امنح Dani الإذن من إعدادات النظام > الخصوصية والأمن > تسهيلات الاستخدام، ثم حاول مرة أخرى.",
  "teachDesktop.unsupported": "لا يتوفر تسجيل النقرات والكتابة إلا في تطبيق Mac.",
  "teachDesktop.error": "تعذر التسجيل. حاول مرة أخرى.",
  "teachDesktop.request":
    "أنشئ مهارة من سير العمل الذي علّمته لك للتو، واسمه «{name}». استخدم list_taught_workflows ثم draft_workflow_skill مع معرّف سير العمل. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
