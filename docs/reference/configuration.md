---
title: Configuration
description: Reference for docwright.config.ts and the defineDocwrightConfig interface.
sidebar_position: 6
tags: [configuration, reference]
---

# Configuration

Each repository defines `docwright.config.ts`:

```ts
import { defineDocwrightConfig } from "docwright";

export default defineDocwrightConfig({
  project: { name, tagline, repoUrl, docsUrl, license },
  site: { organizationName, projectName, baseUrl, editUrl },
  search: { provider: "local" },
  agent: { llms: true, markdownMirrors: true, openwiki: "off" },
  docs: { versioning: "off", api: "none" }
});
```

## Project

- `name`: Display name and `llms.txt` heading.
- `tagline`: Site description and agent summary.
- `repoUrl`: Public repository URL.
- `docsUrl`: Public docs base URL, including the GitHub Pages project path when needed.
- `license`: License label shown in metadata and footer.

Public URLs must use HTTP or HTTPS without embedded credentials, query strings, or fragments. `site.baseUrl` must be a safe absolute path that starts and ends with `/`.

## Search

Use `provider: "local"` for zero-credential search. Use `provider: "algolia"` only when `appId`, `apiKey`, and `indexName` are configured.

## Agent

Set `openwiki: "repo"` only when the repository should include the scheduled OpenWiki update workflow.
