import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/teachDesktop";

export const messages = {
  "teachDesktop.title": "Bu bilgisayarda öğret",
  "teachDesktop.namePlaceholder": "Bu iş akışını adlandır",
  "teachDesktop.start": "Kaydı başlat",
  "teachDesktop.stop": "Durdur ve kaydet",
  "teachDesktop.cancel": "İptal",
  "teachDesktop.tryAgain": "Tekrar dene",
  "teachDesktop.recording": "Kayıt sürüyor. Adım: {count}",
  "teachDesktop.saved": "{count} adım kaydedildi. İstek mesaj kutunda.",
  "teachDesktop.tooShort": "Kaydedilecek bir şey yok. Önce görevi uygulamalarında yap.",
  "teachDesktop.secretNote": "Yazdığın metin hiçbir zaman kaydedilmez. Parola alanları maskelenir.",
  "teachDesktop.denied":
    "Sistem Ayarları > Gizlilik ve Güvenlik > Erişilebilirlik bölümünde Dani’ye izin ver, ardından tekrar dene.",
  "teachDesktop.unsupported": "Tıklamalar ve yazma işlemleri yalnızca Mac uygulamasında kaydedilebilir.",
  "teachDesktop.error": "Kayıt yapılamadı. Tekrar dene.",
  "teachDesktop.request":
    "Az önce öğrettiğim iş akışından «{name}» adlı bir beceri oluştur. Önce list_taught_workflows, ardından iş akışının kimliğiyle draft_workflow_skill aracını kullan. (workflowId: {id}).",
} as const satisfies PartialTranslation<typeof source>;
