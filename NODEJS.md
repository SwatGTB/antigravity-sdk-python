# JavaScript / Node.js task-agent example

This repository is primarily the Python Google Antigravity SDK. The files
`node-agent.mjs` and `package.json` add a small, separate Node.js example that
uses Google's Gemini API to propose a task plan.

## Requirements and setup

- Node.js 20 or newer
- A Gemini API key

```sh
npm install
export GEMINI_API_KEY="your_api_key_here"
npm run agent -- "Summarize how to prepare for a project kickoff"
```

On Windows PowerShell, set the key with:

```powershell
$env:GEMINI_API_KEY="your_api_key_here"
```

The model may propose either an answer-only result or a note. The only local
side effect supported by this example is creating a Markdown note inside
`./agent-data/notes/`, and it asks for confirmation before writing. It does
not execute shell commands or accept an arbitrary output path. Set
`GEMINI_MODEL` to override the default model name if needed.

This is an illustrative, minimal example—not a replacement for the Python SDK
and not a general-purpose autonomous computer-control agent.
