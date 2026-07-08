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

## sync

Updates managed shell files and workflows. It does not overwrite authored docs.

## doctor

Validates config, required front matter, stable docs paths, internal links, generated agent artifacts, search settings, and optional OpenWiki workflow rules.

## generate-agent-artifacts

Generates root `llms.txt`, `llms-full.txt`, and `docs-index.json` from the canonical `docs/` tree. The Docusaurus build emits public Markdown mirrors into `website/build/docs/`.
