#!/usr/bin/env node
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import path, { basename, join, resolve } from "node:path";
import { promisify } from "node:util";
import { createJiti } from "jiti";
import {
  defaultConfigFile,
  defineDocwrightConfig,
  generateAgentArtifacts,
  runDoctor,
  scaffoldDocwright,
  type DocwrightConfig
} from "docwright";
import { pathExists, writeText } from "docwright/fs";

const requireFromCli = createRequire(import.meta.url);
const execFileAsync = promisify(execFile);

type Command = "init" | "sync" | "doctor" | "generate-agent-artifacts" | "help";

type ParsedArgs = {
  command: Command;
  cwd: string;
};

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.command === "help") {
    process.stdout.write(helpText());
    return;
  }

  if (args.command === "init") {
    await init(args.cwd);
    return;
  }

  const config = await loadConfig(args.cwd);

  if (args.command === "sync") {
    const changed = await scaffoldDocwright({ rootDir: args.cwd, config, mode: "sync" });
    printChanged(changed, "Synced Docwright managed files.");
    return;
  }

  if (args.command === "generate-agent-artifacts") {
    const result = await generateAgentArtifacts({
      rootDir: args.cwd,
      config,
      includeMarkdownMirrors: false
    });
    process.stdout.write(
      `Generated ${result.files.length} root agent artifact files from ${result.pages.length} docs pages.\n`
    );
    return;
  }

  const result = await runDoctor({ rootDir: args.cwd, config });

  for (const warning of result.warnings) {
    process.stderr.write(`warning: ${warning}\n`);
  }

  if (result.errors.length > 0) {
    for (const error of result.errors) {
      process.stderr.write(`error: ${error}\n`);
    }

    process.exitCode = 1;
    return;
  }

  process.stdout.write("Docwright doctor passed.\n");
}

async function init(cwd: string): Promise<void> {
  const configPath = join(cwd, "docwright.config.ts");

  if (!(await pathExists(configPath))) {
    const remoteProject = await readGitHubRemoteProject(cwd);
    await writeText(
      configPath,
      defaultConfigFile(remoteProject?.repo ?? basename(cwd), remoteProject)
    );
  }

  const config = await loadConfig(cwd);
  const changed = await scaffoldDocwright({ rootDir: cwd, config, mode: "init" });
  const generated = await generateAgentArtifacts({
    rootDir: cwd,
    config,
    includeMarkdownMirrors: false
  });

  for (const filePath of generated.files) {
    changed.push(path.relative(cwd, filePath).replaceAll(path.sep, "/"));
  }

  printChanged(changed, "Initialized Docwright.");
}

async function loadConfig(cwd: string): Promise<DocwrightConfig> {
  const candidates = [
    "docwright.config.ts",
    "docwright.config.mts",
    "docwright.config.js",
    "docwright.config.mjs"
  ];
  const configPath = candidates.map((candidate) => join(cwd, candidate)).find(Boolean);

  for (const candidate of candidates) {
    const absolute = join(cwd, candidate);

    if (!(await pathExists(absolute))) {
      continue;
    }

    const jiti = createJiti(import.meta.url, {
      alias: {
        docwright: requireFromCli.resolve("docwright")
      },
      moduleCache: false,
      interopDefault: true
    });
    const loaded = (await jiti.import(absolute)) as unknown;
    const config = getConfigExport(loaded);

    if (!config) {
      throw new Error(`${candidate} did not export a Docwright config.`);
    }

    return defineDocwrightConfig(config);
  }

  throw new Error(
    `No Docwright config found at ${configPath}. Run create-docwright init first.`
  );
}

type GitHubRemoteProject = {
  owner: string;
  repo: string;
};

async function readGitHubRemoteProject(
  cwd: string
): Promise<GitHubRemoteProject | undefined> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", cwd, "remote", "get-url", "origin"]);
    return parseGitHubRemoteUrl(stdout.trim());
  } catch {
    return undefined;
  }
}

function parseGitHubRemoteUrl(remoteUrl: string): GitHubRemoteProject | undefined {
  const match =
    /^git@github\.com:(?<owner>[^/]+)\/(?<repo>[^/]+?)(?:\.git)?$/u.exec(
      remoteUrl
    ) ??
    /^https:\/\/github\.com\/(?<owner>[^/]+)\/(?<repo>[^/]+?)(?:\.git)?(?:\/)?$/u.exec(
      remoteUrl
    ) ??
    /^ssh:\/\/git@github\.com\/(?<owner>[^/]+)\/(?<repo>[^/]+?)(?:\.git)?(?:\/)?$/u.exec(
      remoteUrl
    );

  if (!match?.groups) {
    return undefined;
  }

  const owner = match.groups.owner;
  const repo = match.groups.repo;

  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,38})$/iu.test(owner) ||
    !/^[a-z0-9._-]+$/iu.test(repo)
  ) {
    return undefined;
  }

  return {
    owner,
    repo
  };
}

function getConfigExport(loaded: unknown): DocwrightConfig {
  if (
    typeof loaded === "object" &&
    loaded !== null &&
    "default" in loaded &&
    (loaded as { default?: unknown }).default
  ) {
    return (loaded as { default: DocwrightConfig }).default;
  }

  return loaded as DocwrightConfig;
}

function parseArgs(argv: string[]): ParsedArgs {
  let cwd = process.cwd();
  let command: Command | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--cwd") {
      const value = argv[index + 1];

      if (!value) {
        throw new Error("--cwd requires a path.");
      }

      cwd = resolve(value);
      index += 1;
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      command = "help";
      continue;
    }

    if (!command) {
      if (isCommand(arg)) {
        command = arg;
        continue;
      }

      throw new Error(`Unknown command: ${arg}`);
    }

    throw new Error(`Unexpected argument: ${arg}`);
  }

  return {
    command: command ?? "help",
    cwd
  };
}

function isCommand(value: string): value is Command {
  return (
    value === "init" ||
    value === "sync" ||
    value === "doctor" ||
    value === "generate-agent-artifacts" ||
    value === "help"
  );
}

function printChanged(changed: string[], heading: string): void {
  process.stdout.write(`${heading}\n`);

  if (changed.length === 0) {
    process.stdout.write("No files changed.\n");
    return;
  }

  for (const filePath of changed) {
    process.stdout.write(`- ${filePath}\n`);
  }
}

function helpText(): string {
  return `create-docwright

Alias: docwright

Usage:
  create-docwright init [--cwd <path>]
  create-docwright sync [--cwd <path>]
  create-docwright doctor [--cwd <path>]
  create-docwright generate-agent-artifacts [--cwd <path>]

Commands:
  init                      Scaffold docs, website shell, workflows, and config.
  sync                      Update managed shell/workflow files only.
  doctor                    Validate docs metadata, links, generated artifacts, and workflows.
  generate-agent-artifacts  Generate root llms.txt, llms-full.txt, and docs-index.json.
`;
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
