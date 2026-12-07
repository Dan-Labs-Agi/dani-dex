import { CALLBACK_PAGE_MARK } from "./callback-page-mark";

const SUCCESS_STYLE = `
:root{color-scheme:dark}
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{display:grid;place-items:center;background:radial-gradient(1200px 700px at 50% 38%,#2a1d46 0%,#120d1f 55%,#0b0813 100%);color:#f3eefb;font:500 18px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
main{display:flex;flex-direction:column;align-items:center;gap:26px;padding:32px;text-align:center;max-width:30rem;animation:rise .7s cubic-bezier(.2,.8,.2,1) both}
.mark{position:relative;width:132px;height:132px}
.mark img{width:100%;height:100%;border-radius:30px;display:block;box-shadow:0 18px 60px rgba(150,100,255,.35),0 0 0 1px rgba(255,255,255,.06);animation:float 5s ease-in-out infinite}
.badge{position:absolute;right:-10px;bottom:-10px;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:#35c98a;box-shadow:0 6px 18px rgba(0,0,0,.4),0 0 0 4px #120d1f;animation:pop .5s .35s cubic-bezier(.3,1.6,.5,1) both}
.badge svg{width:22px;height:22px;stroke:#fff;stroke-width:3.2;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:24;stroke-dashoffset:24;animation:draw .45s .7s ease forwards}
.fail .badge{background:#e5744f}
.fail .mark img{filter:saturate(.55) brightness(.85)}
p{margin:0;font-size:1.15rem;letter-spacing:.005em;text-wrap:balance}
.brand{font-size:.78rem;letter-spacing:.22em;text-transform:uppercase;color:#9a8dba;font-weight:600}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes float{50%{transform:translateY(-6px)}}
@keyframes pop{from{opacity:0;transform:scale(.3)}to{opacity:1;transform:none}}
@keyframes draw{to{stroke-dashoffset:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.badge svg{stroke-dashoffset:0}}
`;

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The page a sign-in or connect callback shows in the browser: Dani character, calm dark look, a clear success or error state. */
export function callbackPage(locale: string, message: string, ok: boolean): string {
  const closeScript = ok ? "<script>setTimeout(function(){try{window.close()}catch(e){}},2200)</script>" : "";
  return `<!doctype html><html lang="${escapeHtml(locale)}" class="${ok ? "ok" : "fail"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Dani Dex</title><style>${SUCCESS_STYLE}</style></head><body><main role="${ok ? "status" : "alert"}"><div class="mark"><img src="${CALLBACK_PAGE_MARK}" alt="" width="132" height="132"><span class="badge">${ok ? CHECK : CROSS}</span></div><p>${escapeHtml(message)}</p><span class="brand">Dani Dex</span></main>${closeScript}</body></html>`;
}
