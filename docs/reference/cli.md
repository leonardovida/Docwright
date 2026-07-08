---
title: CLI
description: Reference for create-docwright commands and their intended behavior.
sidebar_position: 7
tags: [cli, reference]
---

# CLI

`create-docwright` provides four commands.

## init

Scaffolds `docs/`, `website/`, `AGENTS.md`, root package scripts, workflows, generated root agent artifacts, and a starter `docwright.config.ts` when missing.

When the current repository has a GitHub `origin` remote, `init` uses that owner and repository name for the default repo, Pages, edit, and base URLs. Without a GitHub remote, it leaves `OWNER` placeholders and `doctor` reports warnings until they are replaced.

## sync

Updates managed shell files and workflows. It does not overwrite authored docs.

## doctor

Validates config, required front matter, stable docs paths, internal links, generated agent artifacts, search settings, and optional OpenWiki workflow rules.

## generate-agent-artifacts

Generates root `llms.txt`, `llms-full.txt`, and `docs-index.json` from the canonical `docs/` tree. The command does not write Markdown mirrors into source `docs/`; the Docusaurus build emits public Markdown mirrors into `website/build/docs/`.
