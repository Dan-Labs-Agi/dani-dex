---
name: "Oh My Hermes Install"
description: "Install-this-tool skill. Sets up Oh My Hermes (MIT), a free ultrawork agent for Hermes that runs goals as parallel graphs of small tasks, with model chains per task type. Use when you use Hermes and want planned, verified multi-step runs."
---

# Oh My Hermes Install

This skill installs a tool. The tool is Oh My Hermes (OMH) by rlaope (https://github.com/rlaope/oh-my-hermes, MIT License, site https://omher.app). It is free. It uses the model providers the user already has.

## Check first

1. Run `omh --help`. If it prints help, skip to "Use it".
2. Say what you will do and ask the user to approve. The official step runs an install script from omher.app. Offer to show the script first (https://omher.app/install) so the user can read it.
3. Windows and other options are in docs/INSTALLATION.md in the repository.

## Install

After approval, on macOS or Linux:

```sh
curl -fsSL https://omher.app/install | sh
omh setup
```

On Windows (PowerShell 5.1 or newer) the README gives `irm https://omher.app/install.ps1 | iex`. Read the script before running it. `omh setup` walks the user through model setup. Let the user choose models and enter keys in the tool itself. Never ask for a key in chat.

## Use it

- `omh model` opens the model picker.
- `/dag-ulw` turns a goal into a graph of small tasks that run in parallel, checked by a separate task.
- Update later with `omh update`.

## Check it worked

Run `omh --help` and show the real output. If anything fails, show the error. Do not say it worked.
