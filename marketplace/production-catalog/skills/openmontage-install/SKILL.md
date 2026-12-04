---
name: "OpenMontage Install"
description: "Install-this-tool skill. Sets up OpenMontage, a free, open-source system (AGPL-3.0) that lets an agent plan, narrate, edit and render videos. Needs Python 3.10 or newer, FFmpeg and Node.js. Use when you want an agent to produce a video from a prompt using free tools only."
---

# OpenMontage Install

This skill installs a tool. The tool is OpenMontage (https://github.com/OpenMontageInc/OpenMontage). It is free software under the GNU Affero General Public License v3 (AGPL-3.0). The license, copyright and attribution stay with the project. Tell the user this before installing, and do not remove or edit the license files.

## Check first

1. Check the three programs it needs: `python3 --version` (3.10 or newer), `ffmpeg -version`, `node --version` (the README names the patched Node 22.23.4 or newer, 24.22.1 or newer, or 26.12.1 or newer). If one is missing, tell the user which and stop. Do not install system programs without approval.
2. Say what you will do and ask the user to approve: download the repository (about 165 MB) and install its Python and Node packages in a local folder.
3. Free only. The tool can call paid video, image and voice services if a key is set. Do not set or ask for any paid key. Use the local free voice (piper-tts) and real or royalty-free footage.

## Install

After approval, in a folder the user picks:

```bash
git clone https://github.com/OpenMontageInc/OpenMontage.git
cd OpenMontage
make setup
```

The README's no-`make` path creates a Python virtual environment, installs `requirements.txt`, runs `npm install` in `remotion-composer`, installs `piper-tts` and copies `.env.example` to `.env`. On Windows, if `npm install` fails with `ERR_INVALID_ARG_TYPE`, run `npx --yes npm install` instead.

## Use it

Open the cloned project folder as the working folder and give the agent a plain request, for example a 60-second explainer or a documentary montage from real footage. Follow the project's own AGENT_GUIDE.md. The project checks its own output (ffprobe checks, frame sampling, audio levels) before it shows a result. Show the user those checks.

## Check it worked

Show real output of the setup command. If it fails, show the error. Do not say the video tool works until a short test render finishes and the file plays.
