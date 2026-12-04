---
name: "SkillClaw Install"
description: "Install-this-tool skill. Sets up SkillClaw (MIT), a local helper that lets an agent's skills improve from real use in the background. Needs Python 3.10 or newer and a model provider key that you already have. Use when you want skills that refine themselves from your own sessions."
---

# SkillClaw Install

This skill installs a tool. The tool is SkillClaw by AMAP-ML (https://github.com/AMAP-ML/SkillClaw, MIT License). The software is free. It calls a language model that you pay for or get free, so check the cost before you start.

## Check first

1. It needs Python 3.10 or newer: run `python3 --version`.
2. It needs a model provider that exposes an OpenAI-compatible API, or AWS Bedrock. Ask the user which one. If they have no key they already use, stop. Do not sign them up for a paid plan.
3. Ask the user to approve the install. Say it downloads the repository and builds a local Python environment.

## Install (single user, one machine)

After approval, on macOS or Linux:

```bash
git clone https://github.com/AMAP-ML/SkillClaw.git && cd SkillClaw
bash scripts/install_skillclaw.sh
source .venv/bin/activate
skillclaw setup
skillclaw start --daemon
```

On Windows the repository has no installer script. Follow the manual Python steps in the repository README, Path A. Let the user type any API key into the tool's own setup. Never ask for the key in chat and never write it into a file yourself.

## Check it worked

Run `skillclaw status`. The README says a healthy client reports `running`. Show real output. Do not claim success without it.

## Limits

- Skip the shared evolve server unless the user runs a team group. The README explains it.
- Skill changes it makes come from the user's own sessions. Tell the user that.
