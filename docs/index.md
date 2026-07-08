---
title: Docwright
description: Overview of the reusable OSS documentation toolkit and its default documentation architecture.
sidebar_position: 1
tags: [overview, docusaurus, agents]
---

# Docwright

Docwright gives open source repositories a shared documentation foundation built on Docusaurus. The goal is to keep each project focused on its own documentation while reusing strong defaults for navigation, style, search, SEO, generated agent artifacts, workflows, and validation.

Use this site to understand the template, adopt it in a repository, and maintain it safely across many projects.

## Where To Start

- [Install the toolkit](./start-here/install.md)
- [Create a docs site](./start-here/quickstart.md)
- [Adopt it in an existing repository](./guides/adopt-in-repo.md)
- [Configure project settings](./reference/configuration.md)
- [Read the agent notes](./for-agents.md)

## What It Provides

- A shared Docusaurus v3 configuration with local search by default.
- A syncable `website/` shell that keeps `docs/` as the canonical source.
- Generated `llms.txt`, `llms-full.txt`, Markdown mirrors, and `docs-index.json`.
- Optional OpenWiki update workflow for supplemental generated agent context.
- CI validation for metadata, links, generated artifacts, and workflow rules.

## Current Dogfood Config

This repository publishes itself as Docwright at `https://leonardovida.github.io/Docwright`.
