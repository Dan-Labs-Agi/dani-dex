import base from "./electron.vite.config";
const cfg: any = base;
export default {
  main: { ...cfg.main, build: { ...cfg.main.build, minify: false, sourcemap: false } },
  preload: cfg.preload,
  renderer: cfg.renderer,
};
