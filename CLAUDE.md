# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in this repository.

## Core Instructions

Read **[`AGENTS.md`](AGENTS.md)** first — it is the single source of truth for project constraints (plain ES modules, no bundler/`npm install`, zero external network requests, Turkish UI/comments/commits), commands, architecture, critical invariants, and tests.

## Claude Code Specifics

- **Local dev server:** `.claude/launch.json` runs `python3 tools/serve.py 8123` (no browser auto-open).
- **MCP server (`.mcp.json`):** `tools/mcp/derinlik-maps.mjs` is registered automatically as `derinlik-maps` (verify with `/mcp`). It writes directly to `maps/` without the official map password and hot-reloads `js/maps/core.js` on edits; new or renamed MCP tools require restarting Claude Code.
- **Map authoring skill:** `.claude/skills/derinlik-harita` points at the MCP server's built-in guides (`tools/mcp/guides/*.md`: `genel`, `uydu-cizim`, `izobat`, `resif`, `doldurma`), served via the `guide` tool, `derinlik://rehber/<topic>` resources, and prompts (`harita-uydu-cizim`, `harita-izobat`).
- **Sync rule:** Whenever an editor feature or `js/maps/core.js` change alters what a map can express, update `tools/mcp/derinlik-maps.mjs`, the relevant `tools/mcp/guides/*.md`, and `AGENTS.md` in the same change.
