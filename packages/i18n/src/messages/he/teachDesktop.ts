import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "הדגמה במחשב הזה",
  "teachDesktop.namePlaceholder": "שם לתהליך העבודה",
  "teachDesktop.start": "התחלת הקלטה",
  "teachDesktop.stop": "עצירה ושמירה",
  "teachDesktop.cancel": "ביטול",
  "teachDesktop.tryAgain": "ניסיון חוזר",
  "teachDesktop.recording": "הקלטה מתבצעת. שלבים: {count}",
  "teachDesktop.saved": "מספר השלבים שנשמרו: {count}. הבקשה נמצאת בתיבת ההודעה.",
  "teachDesktop.tooShort": "אין מה לשמור. יש לבצע קודם את המשימה באפליקציות.",
  "teachDesktop.secretNote": "טקסט שמוקלד לעולם לא נשמר. שדות סיסמה מוסתרים.",
  "teachDesktop.denied": "יש לתת ל-Dani הרשאה בהגדרות המערכת ← פרטיות ואבטחה ← נגישות, ואז לנסות שוב.",
  "teachDesktop.unsupported": "אפשר להקליט לחיצות והקלדה רק באפליקציה ל-Mac.",
  "teachDesktop.error": "לא ניתן היה להקליט. אפשר לנסות שוב.",
  "teachDesktop.request":
    "יש ליצור מיומנות בשם ״{name}״ מתהליך העבודה שהדגמתי. יש להשתמש ב-list_taught_workflows ואז ב-draft_workflow_skill עם המזהה של תהליך העבודה. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
