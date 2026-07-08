import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  defineDocwrightConfig,
  generateAgentArtifacts,
  runDoctor,
  createDocwrightDocusaurusConfig,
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
    await expect(
      readFile(path.join(rootDir, "docs/index.md"), "utf8")
    ).resolves.toContain("title: Test Project");
    expect(result.files.map((filePath) => path.relative(rootDir, filePath))).not.toContain(
      "docs/index.md"
    );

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

  it("refuses to write Markdown mirrors into source docs", async () => {
    const rootDir = await tempRepo();
    const config = testConfig();

    await writeDocIndex(rootDir);

    await expect(
      generateAgentArtifacts({
        rootDir,
        config,
        includeMarkdownMirrors: true
      })
    ).rejects.toThrow("would overwrite docs/");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("doctor reports missing docs directory without throwing", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "docwright-test-"));
    const config = testConfig();

    const result = await runDoctor({ rootDir, config });

    expect(result.errors).toContain("docs/ directory is required.");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("doctor warns when generated config placeholders remain", async () => {
    const rootDir = await tempRepo();
    const config = defineDocwrightConfig({
      ...testConfig(),
      project: {
        ...testConfig().project,
        repoUrl: "https://github.com/OWNER/test-project",
        docsUrl: "https://OWNER.github.io/test-project"
      },
      site: {
        ...testConfig().site,
        organizationName: "OWNER",
        editUrl: "https://github.com/OWNER/test-project/edit/main/"
      }
    });

    await writeDocIndex(rootDir);
    await generateAgentArtifacts({ rootDir, config });

    const result = await runDoctor({ rootDir, config });

    expect(result.errors).toEqual([]);
    expect(result.warnings.join("\n")).toContain("OWNER placeholder");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("doctor ignores code-block links and parses markdown link targets", async () => {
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

[Guide](./guide.md#install "Read the guide")
[Search](./guide.md?tab=install)
[Phone](tel:+15555550100)

\`\`\`md
[Example only](./missing.md)
\`\`\`
`,
      "utf8"
    );
    await writeFile(
      path.join(rootDir, "docs/guide.md"),
      `---
title: Guide
description: Guide page for testing markdown link validation.
sidebar_position: 2
---

# Guide
`,
      "utf8"
    );

    await generateAgentArtifacts({ rootDir, config });

    const result = await runDoctor({ rootDir, config });

    expect(result.errors).toEqual([]);

    await rm(rootDir, { recursive: true, force: true });
  });

  it("points local search at the repo-level docs directory", () => {
    const config = createDocwrightDocusaurusConfig(testConfig());
    const plugins = config.plugins as unknown[];
    const localSearchPlugin = plugins.find(
      (plugin): plugin is [string, { docsDir: string }] =>
        Array.isArray(plugin) && plugin[0] === "@easyops-cn/docusaurus-search-local"
    );

    expect(localSearchPlugin?.[1].docsDir).toBe("../docs");
  });

  it("only links OpenWiki when generated content exists", async () => {
    const rootDir = await tempRepo();
    const config = defineDocwrightConfig({
      ...testConfig(),
      agent: { llms: true, markdownMirrors: true, openwiki: "repo" }
    });

    await writeDocIndex(rootDir);
    await generateAgentArtifacts({ rootDir, config });
    await expect(readFile(path.join(rootDir, "llms.txt"), "utf8")).resolves.not.toContain(
      "OpenWiki quickstart"
    );

    await mkdir(path.join(rootDir, "openwiki"), { recursive: true });
    await writeFile(
      path.join(rootDir, "openwiki/quickstart.md"),
      "# OpenWiki quickstart\n",
      "utf8"
    );

    await generateAgentArtifacts({ rootDir, config });
    await expect(readFile(path.join(rootDir, "llms.txt"), "utf8")).resolves.toContain(
      "OpenWiki quickstart"
    );

    await rm(rootDir, { recursive: true, force: true });
  });
});

async function tempRepo(): Promise<string> {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "docwright-test-"));
  await mkdir(path.join(rootDir, "docs"), { recursive: true });
  return rootDir;
}

async function writeDocIndex(rootDir: string): Promise<void> {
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
