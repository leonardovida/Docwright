---
title: Agent Exposure
description: Explain the generated files that make the documentation easy for agents and LLM tools to consume.
sidebar_position: 5
tags: [agents, llms, geo]
---

# Agent Exposure

Docwright exposes the same documentation in formats optimized for different readers.

- `docs/` is the canonical human-authored source.
- `llms.txt` is the concise agent entrypoint.
- `llms-full.txt` is the complete public docs corpus in one Markdown file.
- `docs-index.json` is a structured page index for tools.
- Generated Markdown mirrors make the public Docusaurus site readable without HTML extraction.
- OpenWiki can add supplemental generated repository context under `openwiki/` when enabled.

OpenWiki is intentionally optional. It is useful for agents, but generated text should enter the repository through review PRs and should not replace curated docs.

The dogfood config for Docwright enables OpenWiki as repository-local supplemental context.
