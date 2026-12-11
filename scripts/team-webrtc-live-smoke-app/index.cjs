const { app } = require("electron");

void import("../e2e/hosting/team-webrtc-live-smoke.mjs").catch((error) => {
  console.error(error);
  app.exit(1);
});
