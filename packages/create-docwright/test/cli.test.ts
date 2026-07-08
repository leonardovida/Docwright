import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
});
