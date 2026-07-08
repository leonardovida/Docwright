---
title: Development
description: Build, test, and verify the Docwright toolkit locally.
sidebar_position: 9
tags: [development, contributing]
---

# Development

Run the full local verification command before changing shared behavior:

```sh
pnpm verify
```

Focused commands:

```sh
pnpm build
pnpm test
pnpm docwright:generate-agent-artifacts
pnpm docwright:doctor
pnpm docwright:build
```

When changing generated output, update tests and regenerate the root artifacts.
