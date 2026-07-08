import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  defineDocwrightConfig,
  generateAgentArtifacts,
  runDoctor,
  type DocwrightConfig
} from "../src/index.js";

describe("agent artifacts", () => {
  it("generates deterministic llms files and a docs index", async () => {
    const rootDir = await tempRepo();
    const config = testConfig();

    await writeFile(
      path.join(rootDir, "docs/index.md"),
      `---
title: Test Project
description: Project overview for agents and users.
sidebar_position: 1
tags: [overview]
---

# Test Project

Hello.
`,
      "utf8"
    );

    const result = await generateAgentArtifacts({ rootDir, config });

    expect(result.pages).toHaveLength(1);
    await expect(readFile(path.join(rootDir, "llms.txt"), "utf8")).resolves.toContain(
      "# Test Project"
    );
    await expect(
      readFile(path.join(rootDir, "llms-full.txt"), "utf8")
    ).resolves.toContain("Project overview for agents and users.");
    await expect(
      readFile(path.join(rootDir, "docs-index.json"), "utf8")
    ).resolves.toContain('"schemaVersion": 1');

    await rm(rootDir, { recursive: true, force: true });
  });

  it("doctor reports stale generated artifacts", async () => {
    const rootDir = await tempRepo();
    const config = testConfig();

    await writeFile(
      path.join(rootDir, "docs/index.md"),
      `---
title: Test Project
description: Project overview for agents and users.
sidebar_position: 1
---

# Test Project
`,
      "utf8"
    );
    await writeFile(path.join(rootDir, "llms.txt"), "stale\n", "utf8");
    await writeFile(path.join(rootDir, "llms-full.txt"), "stale\n", "utf8");
    await writeFile(path.join(rootDir, "docs-index.json"), "{}\n", "utf8");

    const result = await runDoctor({ rootDir, config });

    expect(result.errors.join("\n")).toContain("llms.txt is stale");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("doctor reports missing docs directory without throwing", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "docwright-test-"));
    const config = testConfig();

    const result = await runDoctor({ rootDir, config });

    expect(result.errors).toContain("docs/ directory is required.");

    await rm(rootDir, { recursive: true, force: true });
  });
});

async function tempRepo(): Promise<string> {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "docwright-test-"));
  await import("node:fs/promises").then(({ mkdir }) =>
    mkdir(path.join(rootDir, "docs"), { recursive: true })
  );
  return rootDir;
}

function testConfig(): DocwrightConfig {
  return defineDocwrightConfig({
    project: {
      name: "Test Project",
      tagline: "Docs for testing.",
      repoUrl: "https://github.com/example/test-project",
      docsUrl: "https://example.github.io/test-project",
      license: "MIT"
    },
    site: {
      organizationName: "example",
      projectName: "test-project",
      baseUrl: "/test-project/",
      editUrl: "https://github.com/example/test-project/edit/main/"
    },
    search: { provider: "local" },
    agent: { llms: true, markdownMirrors: true, openwiki: "off" },
    docs: { versioning: "off", api: "none" }
  });
}
