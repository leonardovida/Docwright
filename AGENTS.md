## Docwright

This repository dogfoods the reusable OSS documentation template.

Start here:

- [Docs overview](docs/index.md)
- [For agents](docs/for-agents.md)
- [LLM index](llms.txt)
- [Generated docs index](docs-index.json)

The canonical docs source is `docs/`. The Docusaurus shell lives in `website/`. Generated agent artifacts at the repository root are derived from `docs/` and should be refreshed with `pnpm generate-agent-artifacts`.

When changing managed template behavior, update `packages/docwright` or `packages/create-docwright`, then run `pnpm verify`.

<!-- docwright:start -->
## Docwright

Canonical documentation lives in `docs/`. Start with:

- [Docs overview](docs/index.md)
- [For agents](docs/for-agents.md)
- [LLM index](llms.txt)
- [Generated docs index](docs-index.json)

Run `pnpm docwright:doctor` before changing documentation infrastructure.
<!-- docwright:end -->
