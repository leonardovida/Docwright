---
title: Adopt In A Repository
description: Add Docwright to an existing open source repository without replacing authored docs.
sidebar_position: 4
tags: [adoption, migration]
---

# Adopt In A Repository

Start by treating existing Markdown docs as source material, not disposable template output.

1. Add the workspace package or published dependency.
2. Run `create-docwright init`.
3. Move or link the current documentation into `docs/`.
4. Update `docwright.config.ts` with the real repository and Pages URLs.
5. Run `pnpm docwright:doctor` and fix missing front matter, unstable paths, and broken links.
6. Run `pnpm docwright:build` and inspect the generated site.

For a project already using Docusaurus, keep its authored pages and replace only infrastructure that is now managed by Docwright.
