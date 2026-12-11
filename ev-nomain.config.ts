import base from "./electron.vite.config";
const cfg: any = base;
export default { preload: cfg.preload, renderer: cfg.renderer };
