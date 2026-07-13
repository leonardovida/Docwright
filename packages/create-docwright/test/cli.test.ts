import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

describe("create-docwright CLI", () => {
  it("init creates an installable docs workspace and root agent artifacts", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const rootPackage = JSON.parse(
      await readFile(path.join(rootDir, "package.json"), "utf8")
    ) as {
      scripts: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const websitePackage = JSON.parse(
      await readFile(path.join(rootDir, "website/package.json"), "utf8")
    ) as {
      dependencies: Record<string, string>;
    };

    expect(rootPackage.scripts["docwright:verify"]).toBeDefined();
    expect(rootPackage.devDependencies["docwright"]).not.toBe("workspace:*");
    expect(websitePackage.dependencies["docwright"]).not.toBe("workspace:*");
    expect(websitePackage.dependencies["@mdx-js/react"]).toBe("3.1.1");
    expect(websitePackage.dependencies["@docusaurus/theme-mermaid"]).toBe("3.10.1");
    expect(websitePackage.dependencies["@docusaurus/theme-search-algolia"]).toBe(
      "3.10.1"
    );
    expect(websitePackage.dependencies["@mermaid-js/layout-elk"]).toBe("0.1.9");
    await expect(
      readFile(path.join(rootDir, "pnpm-workspace.yaml"), "utf8")
    ).resolves.toContain('"website"');
    await expect(readFile(path.join(rootDir, "llms.txt"), "utf8")).resolves.toContain(
      "# "
    );
    await expect(
      readFile(path.join(rootDir, "docs-index.json"), "utf8")
    ).resolves.toContain('"schemaVersion": 1');

    await rm(rootDir, { recursive: true, force: true });
  });

  it("sync preserves authored docs", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);
    const authoredDoc = path.join(rootDir, "docs/index.md");
    await writeFile(
      authoredDoc,
      `---
title: Custom Title
description: Custom description remains owned by the project.
sidebar_position: 1
---

# Custom Title

Project-owned content.
`,
      "utf8"
    );

    await execFileAsync(process.execPath, [cliPath, "sync", "--cwd", rootDir]);

    await expect(readFile(authoredDoc, "utf8")).resolves.toContain(
      "Project-owned content."
    );
    await expect(
      readFile(path.join(rootDir, "website/docusaurus.config.ts"), "utf8")
    ).resolves.toContain("@docwright:managed");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("sync refreshes managed docwright package scripts", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const packagePath = path.join(rootDir, "package.json");
    const packageJson = JSON.parse(await readFile(packagePath, "utf8")) as {
      scripts: Record<string, string>;
    };
    packageJson.scripts["docwright:build"] = "echo stale";
    await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`, "utf8");

    await execFileAsync(process.execPath, [cliPath, "sync", "--cwd", rootDir]);

    const syncedPackage = JSON.parse(await readFile(packagePath, "utf8")) as {
      scripts: Record<string, string>;
    };

    expect(syncedPackage.scripts["docwright:build"]).toContain(
      "--fail-if-no-match"
    );

    await rm(rootDir, { recursive: true, force: true });
  });

  it("init adds website to an existing inline pnpm workspace", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await writeFile(
      path.join(rootDir, "pnpm-workspace.yaml"),
      `packages: []\n\noverrides:\n  example: 1.0.0\n`,
      "utf8"
    );

    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const workspace = await readFile(
      path.join(rootDir, "pnpm-workspace.yaml"),
      "utf8"
    );

    expect(workspace).toContain('  - "website"');
    expect(workspace).toContain("onlyBuiltDependencies:");
    expect(workspace).toContain("  - core-js");
    expect(workspace).toContain("allowBuilds:");
    expect(workspace).toContain("  core-js: true");
    expect(workspace).toContain("overrides:");
    expect(workspace).toContain("  serialize-javascript: 7.0.5");
    expect(workspace).toContain("  uuid: 11.1.1");
    expect(workspace).toContain("overrides:");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("init adds website when website appears outside the packages block", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await writeFile(
      path.join(rootDir, "pnpm-workspace.yaml"),
      `packages:\n  - "packages/*"\n\nonlyBuiltDependencies:\n  - website\n`,
      "utf8"
    );

    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const workspace = await readFile(
      path.join(rootDir, "pnpm-workspace.yaml"),
      "utf8"
    );

    expect(workspace).toContain('  - "website"');
    expect(workspace).toContain('  - "packages/*"');
    expect(workspace).toContain("onlyBuiltDependencies:");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("init repairs pnpm build-policy placeholders", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await writeFile(
      path.join(rootDir, "pnpm-workspace.yaml"),
      `packages: []\nallowBuilds:\n  core-js: set this to true or false\n`,
      "utf8"
    );

    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const workspace = await readFile(
      path.join(rootDir, "pnpm-workspace.yaml"),
      "utf8"
    );

    expect(workspace).toContain('  - "website"');
    expect(workspace).toContain("  - core-js");
    expect(workspace).toContain("  core-js: true");
    expect(workspace).not.toContain("set this to true or false");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("init slugifies default project identifiers", async () => {
    const parentDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const rootDir = path.join(parentDir, "My Project Docs");
    const cliPath = path.resolve("dist/cli.js");

    await mkdir(rootDir);
    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const rootPackage = JSON.parse(
      await readFile(path.join(rootDir, "package.json"), "utf8")
    ) as { name: string };
    const config = await readFile(path.join(rootDir, "docwright.config.ts"), "utf8");

    expect(rootPackage.name).toBe("my-project-docs");
    expect(config).toContain('projectName: "my-project-docs"');
    expect(config).toContain('baseUrl: "/my-project-docs/"');
    expect(config).toContain("https://github.com/OWNER/my-project-docs");

    await rm(parentDir, { recursive: true, force: true });
  });

  it("init infers GitHub owner and repo from origin", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await execFileAsync("git", ["init"], { cwd: rootDir });
    await execFileAsync("git", [
      "remote",
      "add",
      "origin",
      "git@github.com:octo-org/CaseRepo.git"
    ], { cwd: rootDir });
    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const rootPackage = JSON.parse(
      await readFile(path.join(rootDir, "package.json"), "utf8")
    ) as { name: string };
    const config = await readFile(path.join(rootDir, "docwright.config.ts"), "utf8");

    expect(rootPackage.name).toBe("caserepo");
    expect(config).toContain('repoUrl: "https://github.com/octo-org/CaseRepo"');
    expect(config).toContain('docsUrl: "https://octo-org.github.io/CaseRepo"');
    expect(config).toContain('organizationName: "octo-org"');
    expect(config).toContain('projectName: "CaseRepo"');
    expect(config).toContain('baseUrl: "/CaseRepo/"');
    await expect(
      readFile(path.join(rootDir, "docs/index.md"), "utf8")
    ).resolves.toContain('title: "CaseRepo"');
    await expect(
      readFile(path.join(rootDir, "docs/for-agents.md"), "utf8")
    ).resolves.not.toContain("packages/docwright/src");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("ignores unsafe GitHub remote identifiers", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await execFileAsync("git", ["init"], { cwd: rootDir });
    await execFileAsync("git", [
      "remote",
      "add",
      "origin",
      'https://github.com/octo-org/repo";globalThis.pwned=true;//'
    ], { cwd: rootDir });
    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const config = await readFile(path.join(rootDir, "docwright.config.ts"), "utf8");

    expect(config).toContain("https://github.com/OWNER/");
    expect(config).not.toContain("globalThis.pwned");

    await rm(rootDir, { recursive: true, force: true });
  });

  it("escapes project text in the managed homepage", async () => {
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "create-docwright-test-"));
    const cliPath = path.resolve("dist/cli.js");

    await writeFile(
      path.join(rootDir, "docwright.config.ts"),
      `export default {
  project: {
    name: 'Acme "Docs"',
    tagline: 'Fast <docs> & "safe" defaults.',
    repoUrl: "https://github.com/acme/docs",
    docsUrl: "https://acme.github.io/docs",
    license: "MIT"
  },
  site: {
    organizationName: "acme",
    projectName: "docs",
    baseUrl: "/docs/",
    editUrl: "https://github.com/acme/docs/edit/main/"
  },
  search: { provider: "local" },
  agent: { llms: true, markdownMirrors: true, openwiki: "off" },
  docs: { versioning: "off", api: "none" }
};
`,
      "utf8"
    );

    await execFileAsync(process.execPath, [cliPath, "init", "--cwd", rootDir]);

    const homePage = await readFile(
      path.join(rootDir, "website/src/pages/index.tsx"),
      "utf8"
    );

    expect(homePage).toContain('const projectName = "Acme \\"Docs\\"";');
    expect(homePage).toContain(
      'const projectTagline = "Fast <docs> & \\"safe\\" defaults.";'
    );
    expect(homePage).toContain("<h1>{projectName}</h1>");

    await rm(rootDir, { recursive: true, force: true });
  });
});
