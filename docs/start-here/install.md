---
title: Install
description: Install the Docwright workspace dependencies and verify the local toolkit.
sidebar_position: 2
tags: [install, pnpm]
---

# Install

Use Node 22 and pnpm.

```sh
pnpm install
pnpm verify
```

The verify command builds both packages, runs tests, regenerates agent artifacts, validates the repository with the doctor, and builds the Docusaurus site.

The dogfood site is configured for `https://leonardovida.github.io/Docwright`.
