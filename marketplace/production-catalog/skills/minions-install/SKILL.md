---
name: "Minions Install"
description: "Install-this-tool skill. Sets up Minions (MIT), a free local dashboard that works as mission control for Hermes agents, at http://localhost:6969. Needs Node.js 18 or newer and Hermes Agent already installed. Use when you run Hermes agents and want one place to watch and direct them."
---

# Minions Install

This skill installs a tool. The tool is Minions by agent37-platform (https://github.com/agent37-platform/minions, MIT License). It is free and runs on this computer.

## Check first

1. Minions works with Hermes Agent (https://hermes-agent.nousresearch.com). If Hermes is not installed, stop and tell the user. Minions has nothing to show without it.
2. Run `node --version`. It must be 18 or newer. If not, tell the user and stop. Do not install Node without approval.
3. Run `minions --version` to see if it is already installed (the README lists this command).

## Install and start

Say what you will do and ask the user to approve. After a yes:

```bash
npx minionsai
```

Then open http://localhost:6969. To check the installed version: `minions --version`, and the latest published one: `npm view minionsai version`. The Settings page also shows the running server version.

## Check it worked

Open http://localhost:6969 and confirm the page loads and lists the user's Hermes agents. If it does not load, show the error text. Do not say it worked.

## Limits

- It is a local dashboard. Do not expose port 6969 to the internet.
- Do not change the user's Hermes setup without approval.
