---
title: For Agents
description: Operational source map and invariants for coding agents working in this repository.
sidebar_position: 10
tags: [agents, source-map]
---

# For Agents

Read this page before editing documentation infrastructure.

## Source Map

- `packages/docwright/src/config.ts` defines the public configuration shape.
- `packages/docwright/src/docusaurus.ts` turns that config into a Docusaurus site.
- `packages/docwright/src/agent-artifacts.ts` generates `llms.txt`, `llms-full.txt`, Markdown mirrors, and `docs-index.json`.
- `packages/docwright/src/doctor.ts` validates docs metadata, links, generated artifacts, and workflows.
- `packages/create-docwright/src/cli.ts` exposes init, sync, doctor, and artifact commands.
- `docs/` is the canonical dogfood documentation.
- `website/` is generated/synced shell infrastructure.

## Invariants

- Do not make OpenWiki the source of truth for public docs.
- Do not overwrite project-authored docs during sync.
- Keep generated artifacts deterministic so stale checks are meaningful.
- Keep local search as the zero-credential default.
- Run `pnpm verify` before declaring the toolkit working.

## Current Project

Docwright publishes docs at `https://leonardovida.github.io/Docwright`.
