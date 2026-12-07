const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{position:relative;overflow:hidden;display:grid;place-items:center;color:#0b2a40;font:500 18px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;background:radial-gradient(circle at 78% 30%,#c9efff 0,#8fd6f7 24%,transparent 52%),linear-gradient(160deg,#6ec6f1 0%,#a4dcf8 48%,#e3f5fe 100%)}
.cloud{position:absolute;width:520px;height:220px;opacity:.75;filter:blur(26px);background:radial-gradient(ellipse at 42% 50%,#fff 0 26%,transparent 62%);animation:drift 38s ease-in-out infinite alternate}
.c1{top:9%;left:-6%}
.c2{top:58%;right:-8%;width:640px;height:260px;animation-duration:52s;animation-direction:alternate-reverse}
.c3{bottom:-6%;left:22%;opacity:.6;animation-duration:44s}
main{position:relative;display:flex;flex-direction:column;align-items:center;gap:20px;padding:44px 52px;text-align:center;max-width:32rem;border-radius:28px;background:rgba(255,255,255,.62);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 24px 70px rgba(10,90,140,.18),0 0 0 1px rgba(255,255,255,.7) inset;animation:rise .7s cubic-bezier(.2,.8,.2,1) both}
.badge{width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:#1fae78;box-shadow:0 10px 26px rgba(31,174,120,.35);animation:pop .5s .2s cubic-bezier(.3,1.6,.5,1) both}
.fail .badge{background:#e2653d;box-shadow:0 10px 26px rgba(226,101,61,.35)}
.badge svg{width:32px;height:32px;stroke:#fff;stroke-width:3.2;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:30;stroke-dashoffset:30;animation:draw .45s .55s ease forwards}
p{margin:0;font-size:1.2rem;letter-spacing:.003em;text-wrap:balance}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes pop{from{opacity:0;transform:scale(.3)}to{opacity:1;transform:none}}
@keyframes draw{to{stroke-dashoffset:0}}
@keyframes drift{to{transform:translateX(80px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.badge svg{stroke-dashoffset:0}}
`;

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The page a sign-in or connect callback shows in the browser: a light sky with soft clouds, a clear success or error state, no logo. */
export function callbackPage(locale: string, message: string, ok: boolean): string {
  const closeScript = ok ? "<script>setTimeout(function(){try{window.close()}catch(e){}},2200)</script>" : "";
  return `<!doctype html><html lang="${escapeHtml(locale)}" class="${ok ? "ok" : "fail"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Dani Dex</title><style>${STYLE}</style></head><body><div class="cloud c1"></div><div class="cloud c2"></div><div class="cloud c3"></div><main role="${ok ? "status" : "alert"}"><div class="badge">${ok ? CHECK : CROSS}</div><p>${escapeHtml(message)}</p></main>${closeScript}</body></html>`;
}
