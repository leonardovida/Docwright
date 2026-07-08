---
title: Architecture
description: Explain how the Docwright toolkit separates authored docs from reusable infrastructure.
sidebar_position: 8
tags: [architecture, docusaurus]
---

# Architecture

Docwright separates repository-owned content from reusable infrastructure.

- `docs/` is owned by the consuming project.
- `website/` is the Docusaurus shell generated and synced by the toolkit.
- `packages/docwright` contains shared config, theme defaults, sidebar defaults, artifact generation, and validation.
- `packages/create-docwright` contains the CLI for scaffolding, syncing, doctor checks, and artifact generation.

This shape keeps documentation readable in GitHub, easy to publish through Docusaurus, and explicit for agents.

Generated files are reproducible from the docs tree. If a generated artifact is stale, the doctor reports it and the fix is to rerun the generator.
