---
title: Quickstart
description: Create or refresh an OSS documentation site using create-docwright.
sidebar_position: 3
tags: [quickstart, cli]
---

# Quickstart

Run the scaffold command in an OSS repository:

```sh
create-docwright init
```

If the repository has a GitHub `origin` remote, the generated `docwright.config.ts` uses that owner and repository name. Otherwise, review the file and replace the owner, repository, and docs URL placeholders with real values.

Generate agent artifacts and validate the site:

```sh
pnpm install
pnpm docwright:verify
```

For ongoing updates, pull the newest `docwright` package and run:

```sh
create-docwright sync
pnpm docwright:verify
```

The command updates managed files in `website/` and `.github/workflows/` while preserving project-authored docs.

This repository uses the same flow for Docwright.
