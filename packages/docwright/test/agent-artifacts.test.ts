import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  defineDocwrightConfig,
  defaultConfigFile,
  collectDocsPages,
  generateAgentArtifacts,
  runDoctor,
  scaffoldDocwright,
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

  it("preserves import and export examples while removing multiline top-level MDX statements", async () => {
    const rootDir = await tempRepo();
    const config = testConfig();

    await writeFile(
      path.join(rootDir, "docs/index.mdx"),
      `---
title: Test Project
description: Project overview for agents and users.
sidebar_position: 1
---

import {
  Example,
  OtherExample
} from "./example";

export const metadata = {
  category: "example"
};

export const bracePattern = /\{/;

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

    expect(full).not.toContain("OtherExample");
    expect(full).not.toContain("category: \"example\"");
    expect(full).not.toContain("bracePattern");
    expect(full).toContain('import { defineConfig } from "example";');
    expect(full).toContain("export default defineConfig({});");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("matches Docusaurus routes for ids, relative slugs, category indexes, and number prefixes", async () => {
    const rootDir = await tempRepo();
    const config = testConfig();

    await writeDocIndex(rootDir);
    await writeDoc(rootDir, "guide/hello.md", "Hello", "id: welcome");
    await writeDoc(rootDir, "guide/other.md", "Other", "slug: ../reference");
    await writeDoc(rootDir, "concepts/readme.md", "Concepts");
    await writeDoc(rootDir, "01-start/02-install.md", "Install");

    const pages = await collectDocsPages(rootDir, config);
    const routes = Object.fromEntries(
      pages.map((page) => [page.relativePath, page.routePath])
    );

    expect(routes).toMatchObject({
      "guide/hello.md": "/docs/guide/welcome",
      "guide/other.md": "/docs/reference",
      "concepts/readme.md": "/docs/concepts",
      "01-start/02-install.md": "/docs/start/install"
    });

    await rm(rootDir, { recursive: true, force: true });
  });

  it("rejects duplicate public routes before writing ambiguous artifacts", async () => {
    const rootDir = await tempRepo();
    const config = testConfig();

    await writeDocIndex(rootDir);
    await writeDoc(rootDir, "one.md", "One", "slug: /same");
    await writeDoc(rootDir, "two.md", "Two", "slug: /same");

    await expect(collectDocsPages(rootDir, config)).rejects.toThrow(
      "Duplicate public route '/docs/same'"
    );

    const result = await runDoctor({ rootDir, config });
    expect(result.errors.join("\n")).toContain("Duplicate public route '/docs/same'");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("reports invalid optional routing front matter", async () => {
    const rootDir = await tempRepo();
    const config = testConfig();

    await writeDocIndex(rootDir);
    await writeDoc(
      rootDir,
      "invalid.md",
      "Invalid",
      "id: nested/id\nslug: 42\nparse_number_prefixes: yes"
    );

    const result = await runDoctor({ rootDir, config });

    expect(result.errors.join("\n")).toContain("front matter 'id' cannot include '/'");
    expect(result.errors.join("\n")).toContain("front matter 'slug' must be a non-empty string");
    expect(result.errors.join("\n")).toContain(
      "front matter 'parse_number_prefixes' must be a boolean"
    );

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

  it("escapes JSON-LD values that could close the script element", () => {
    const config = createDocwrightDocusaurusConfig(
      defineDocwrightConfig({
        ...testConfig(),
        project: {
          ...testConfig().project,
          tagline: "Safe </script><script>alert(1)</script> docs."
        }
      })
    );
    const jsonLd = (config.headTags as Array<{ innerHTML?: string }>).find(
      (tag) => tag.innerHTML
    )?.innerHTML;

    expect(jsonLd).not.toContain("</script>");
    expect(jsonLd).toContain("\\u003c/script\\u003e");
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

  it("rejects unsafe URL components and base paths", () => {
    expect(() =>
      defineDocwrightConfig({
        ...testConfig(),
        project: {
          ...testConfig().project,
          docsUrl: "https://user:password@example.com/docs?preview=true"
        },
        site: { ...testConfig().site, baseUrl: "//example.com/" }
      })
    ).toThrowError(
      /project\.docsUrl must not include URL credentials[\s\S]*project\.docsUrl must not include a query string or fragment[\s\S]*site\.baseUrl must be a safe absolute URL path/u
    );
  });

  it("escapes generated JavaScript config values", () => {
    const config = defaultConfigFile('project"; globalThis.pwned = true; //', {
      owner: 'owner"; globalThis.pwned = true; //',
      repo: 'repo"; globalThis.pwned = true; //'
    });

    expect(config).not.toContain('name: "Project"; globalThis.pwned');
    expect(config).toContain('name: "Repo\\\"; GlobalThis.pwned = True; //"');
    expect(config).toContain('organizationName: "owner\\\"; globalThis.pwned');
  });

  it("pins generated GitHub Actions and withholds checkout credentials", async () => {
    const rootDir = await tempRepo();
    const config = defineDocwrightConfig({
      ...testConfig(),
      agent: { ...testConfig().agent, openwiki: "repo" }
    });

    await scaffoldDocwright({ rootDir, config, mode: "init" });
    const workflows = await Promise.all(
      ["ci.yml", "deploy-docs.yml", "openwiki-update.yml"].map((name) =>
        readFile(path.join(rootDir, ".github/workflows", name), "utf8")
      )
    );
    const workflowText = workflows.join("\n");

    expect(workflowText).not.toMatch(/uses:\s+[^\s#]+@v\d+/u);
    expect(workflowText).toMatch(/uses:\s+actions\/checkout@[a-f0-9]{40}/u);
    expect(workflows[2]).toContain("persist-credentials: false");

    await rm(rootDir, { recursive: true, force: true });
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

async function writeDoc(
  rootDir: string,
  relativePath: string,
  title: string,
  extraFrontMatter = ""
): Promise<void> {
  const filePath = path.join(rootDir, "docs", relativePath);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(
    filePath,
    `---
title: ${title}
description: ${title} documentation for testing.
${extraFrontMatter}
---

# ${title}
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
