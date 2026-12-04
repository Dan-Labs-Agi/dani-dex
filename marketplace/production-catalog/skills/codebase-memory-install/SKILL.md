---
name: "Codebase Memory Install"
description: "Install-this-tool skill. Sets up the free, open-source codebase-memory-mcp tool (MIT), which indexes a code repository into a local knowledge graph so an agent can search code, follow call paths and see architecture. Use when you want faster, cheaper code understanding on a large repository."
---

# Codebase Memory Install

This skill installs a tool. It is not a skill that works by itself. The tool is codebase-memory-mcp by DeusData (https://github.com/DeusData/codebase-memory-mcp, MIT License). It is free. Code is analyzed and stored on this computer.

## Before you install

1. Check if it is already there: run `codebase-memory-mcp --help`. If it prints help, skip to "Use it".
2. Say what you will do and ask the user to approve: download the official release and add it to their agent setup. Do not install without a yes.
3. The official install step runs a script from the project's GitHub repository. Offer to show the script first (https://raw.githubusercontent.com/DeusData/codebase-memory-mcp/main/install.sh) and let the user read it.

## Install

macOS or Linux, after approval:

```bash
curl -fsSL https://raw.githubusercontent.com/DeusData/codebase-memory-mcp/main/install.sh | bash
```

Add `--skip-config` to install only the program and leave the agent setup alone. Windows uses the install.ps1 file from the same repository: download it, read it, then run it. Details: the Quick Start section of the repository README.

Some antivirus tools flag the release binary by mistake. The project documents this in SECURITY.md. Do not turn off antivirus. Tell the user and let them decide.

## Use it

1. Run `codebase-memory-mcp --help` to confirm it installed. If it fails, show the error. Do not say it worked.
2. Ask the user which repository to index, then follow the tool's own `codebase-memory-mcp --help` for the index and search commands.
3. Treat results as leads. Open the real file before you claim something about the code.

## Limits

- It can optionally download a local model for its visual map. Ask before enabling that.
- This skill never installs it silently and never edits the user's agent configuration without approval.
