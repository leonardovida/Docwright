# Docwright

Reusable Docusaurus defaults for OSS repositories that need documentation for both humans and coding agents.

This repository is both the source for the shared toolkit and its dogfood docs site. Each consuming repository owns its `docs/` content, while `docwright` and `create-docwright` provide shared Docusaurus configuration, navigation defaults, search, SEO/GEO metadata, agent artifacts, workflows, and validation.

## Quick Start

```sh
pnpm install
pnpm verify
```

The main commands are:

- `pnpm generate-agent-artifacts` writes `llms.txt`, `llms-full.txt`, and `docs-index.json`.
- `pnpm doctor` validates config, docs metadata, links, generated artifacts, search setup, and optional OpenWiki workflow rules.
- `pnpm docs:build` builds the Docusaurus site.
- `pnpm docwright:verify` runs the same docs-only path used by the generated CI workflow.

The CLI can be used from another repo after publishing or with a workspace/link install:

```sh
create-docwright init
create-docwright sync
pnpm docwright:doctor
pnpm docwright:generate-agent-artifacts
```
