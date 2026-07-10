import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  defineDocwrightConfig,
  generateAgentArtifacts,
  runDoctor,
  createDocwrightDocusaurusConfig,
  createDocwrightSidebars,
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

  it("preserves import and export examples while removing top-level MDX statements", async () => {
    const rootDir = await tempRepo();
    const config = testConfig();

    await writeFile(
      path.join(rootDir, "docs/index.mdx"),
      `---
title: Test Project
description: Project overview for agents and users.
sidebar_position: 1
---

import Example from "./example";

# Test Project

\`\`\`ts
import { defineConfig } from "example";
export default defineConfig({});
\`\`\`
`,
      "utf8"
    );

    await generateAgentArtifacts({ rootDir, config });
    const full = await readFile(path.join(rootDir, "llms-full.txt"), "utf8");

    expect(full).not.toContain('import Example from "./example";');
    expect(full).toContain('import { defineConfig } from "example";');
    expect(full).toContain("export default defineConfig({});");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("links public pages when Markdown mirrors are disabled", async () => {
    const rootDir = await tempRepo();
    const config = defineDocwrightConfig({
      ...testConfig(),
      agent: { llms: true, markdownMirrors: false, openwiki: "off" }
    });

    await writeDocIndex(rootDir);
    await generateAgentArtifacts({ rootDir, config });

    const llms = await readFile(path.join(rootDir, "llms.txt"), "utf8");
    const index = await readFile(path.join(rootDir, "docs-index.json"), "utf8");

    expect(llms).toContain("https://example.github.io/test-project/docs");
    expect(llms).not.toContain("docs/index.md");
    expect(index).toContain('"url": "https://example.github.io/test-project/docs"');
    expect(index).not.toContain("markdownUrl");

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

Inline code is ignored: \`[Example only](./also-missing.md)\`.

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
    expect(config.themes).toContain("@docusaurus/theme-mermaid");
    expect(JSON.stringify(config.headTags)).toContain("SoftwareSourceCode");

    const preset = config.presets?.[0] as [
      string,
      { docs: { editUrl: (options: { docPath: string }) => string } }
    ];
    expect(preset[1].docs.editUrl({ docPath: "guides/example.md" })).toBe(
      "https://github.com/example/test-project/edit/main/docs/guides/example.md"
    );
  });

  it("registers the Algolia theme when Algolia search is configured", () => {
    const config = createDocwrightDocusaurusConfig(
      defineDocwrightConfig({
        ...testConfig(),
        search: {
          provider: "algolia",
          algolia: { appId: "app", apiKey: "key", indexName: "docs" }
        }
      })
    );

    expect(config.themes).toContain("@docusaurus/theme-search-algolia");
  });

  it("autogenerates pages inside the prescribed sidebar categories", () => {
    const sidebars = createDocwrightSidebars();
    const serialized = JSON.stringify(sidebars);

    expect(serialized).toContain('"type":"autogenerated","dirName":"guides"');
    expect(serialized).toContain('"type":"autogenerated","dirName":"reference"');
    expect(serialized).not.toContain("guides/adopt-in-repo");
  });

  it("does not expect disabled agent artifacts in an existing build", async () => {
    const rootDir = await tempRepo();
    const config = defineDocwrightConfig({
      ...testConfig(),
      agent: { llms: false, markdownMirrors: false, openwiki: "off" }
    });

    await writeDocIndex(rootDir);
    await mkdir(path.join(rootDir, "website/build"), { recursive: true });
    await writeFile(path.join(rootDir, "website/build/index.html"), "ok\n", "utf8");
    await writeFile(path.join(rootDir, "website/build/sitemap.xml"), "ok\n", "utf8");

    const result = await runDoctor({ rootDir, config });

    expect(result.errors).toEqual([]);
    expect(result.warnings.join("\n")).not.toContain("llms.txt");
    expect(result.warnings.join("\n")).not.toContain("docs-index.json");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("rejects malformed runtime config with actionable field errors", () => {
    expect(() =>
      defineDocwrightConfig({
        project: {
          name: "",
          tagline: "Docs for testing.",
          repoUrl: "not-a-url",
          docsUrl: "https://example.com",
          license: "MIT"
        },
        site: {
          organizationName: "example",
          projectName: "test-project",
          baseUrl: "test-project",
          editUrl: "https://github.com/example/test-project/edit/main/"
        },
        search: { provider: "invalid" },
        agent: { llms: true, markdownMirrors: true, openwiki: "off" },
        docs: { versioning: "off", api: "none" }
      } as unknown as DocwrightConfig)
    ).toThrowError(
      /project\.name must be a non-empty string[\s\S]*project\.repoUrl must be an absolute http\(s\) URL[\s\S]*site\.baseUrl must start and end[\s\S]*search\.provider must be 'local' or 'algolia'/u
    );
  });

  it("reports malformed config instead of throwing from doctor", async () => {
    const rootDir = await tempRepo();
    await writeDocIndex(rootDir);
    const config = {
      ...testConfig(),
      agent: { ...testConfig().agent, llms: "yes" }
    } as unknown as DocwrightConfig;

    const result = await runDoctor({ rootDir, config });

    expect(result.errors).toContain("agent.llms must be a boolean.");

    await rm(rootDir, { recursive: true, force: true });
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

    const outDir = await mkdtemp(path.join(os.tmpdir(), "docwright-build-"));
    await generateAgentArtifacts({ rootDir, outDir, config });
    await expect(
      readFile(path.join(outDir, "openwiki/quickstart.md"), "utf8")
    ).resolves.toBe("# OpenWiki quickstart\n");

    await rm(outDir, { recursive: true, force: true });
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
