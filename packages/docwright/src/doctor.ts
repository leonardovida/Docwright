import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import matter from "gray-matter";
import {
  collectDocsPages,
  generateAgentArtifacts,
  renderLlmsTxt
} from "./agent-artifacts.js";
import { DocwrightConfig, getDocwrightConfigErrors } from "./config.js";
import { listFilesRecursive, pathExists, readText } from "./fs.js";

export type DoctorOptions = {
  rootDir: string;
  config: DocwrightConfig;
};

export type DoctorResult = {
  errors: string[];
  warnings: string[];
};

export async function runDoctor(options: DoctorOptions): Promise<DoctorResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const docsDir = path.join(options.rootDir, "docs");
  const hasDocsDir = await pathExists(docsDir);

  const configErrors = getDocwrightConfigErrors(options.config);
  errors.push(...configErrors);

  if (configErrors.length > 0) {
    return { errors, warnings };
  }

  if (!(await pathExists(path.join(docsDir, "index.md")))) {
    errors.push("docs/index.md is required.");
  }

  validateConfig(options.config, errors, warnings);

  let pages: Awaited<ReturnType<typeof collectDocsPages>> = [];
  let collectedDocs = false;

  if (hasDocsDir) {
    await validateDocsMetadata(docsDir, errors);
    await validateMarkdownLinks(docsDir, errors);
    try {
      pages = await collectDocsPages(options.rootDir, options.config);
      collectedDocs = true;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  } else {
    errors.push("docs/ directory is required.");
  }

  if (collectedDocs) {
    validateGeneratedArtifacts(options.config, pages, errors);
    await validateGeneratedArtifactsCurrent(options.rootDir, options.config, errors);
  }

  if (options.config.agent.openwiki === "repo") {
    await validateOpenWikiWorkflow(options.rootDir, errors);
  }

  await validateBuildOutputIfPresent(options.rootDir, options.config, warnings);

  return { errors, warnings };
}

function validateConfig(
  config: DocwrightConfig,
  errors: string[],
  warnings: string[]
): void {
  for (const [field, value] of [
    ["project.repoUrl", config.project.repoUrl],
    ["project.docsUrl", config.project.docsUrl],
    ["site.organizationName", config.site.organizationName],
    ["site.editUrl", config.site.editUrl]
  ] as const) {
    if (/\bOWNER\b/u.test(value)) {
      warnings.push(`${field} still contains the generated OWNER placeholder.`);
    }
  }
}

async function validateDocsMetadata(
  docsDir: string,
  errors: string[]
): Promise<void> {
  const files = await listFilesRecursive(docsDir, (filePath) =>
    /\.(md|mdx)$/u.test(filePath)
  );

  for (const filePath of files) {
    if (path.basename(filePath).startsWith("_")) {
      continue;
    }

    const relativePath = path.relative(docsDir, filePath).replaceAll(path.sep, "/");
    const raw = await readText(filePath);
    const parsed = matter(raw);

    if (typeof parsed.data.title !== "string" || !parsed.data.title.trim()) {
      errors.push(`docs/${relativePath} is missing required title front matter.`);
    }

    if (
      typeof parsed.data.description !== "string" ||
      !parsed.data.description.trim()
    ) {
      errors.push(
        `docs/${relativePath} is missing required description front matter.`
      );
    }

    if (!/^[a-z0-9/_-]+\.mdx?$/u.test(relativePath)) {
      errors.push(
        `docs/${relativePath} must use a stable lowercase file path with only letters, numbers, '/', '_' and '-'.`
      );
    }

    for (const field of ["id", "slug"] as const) {
      const value = parsed.data[field];

      if (value !== undefined && (typeof value !== "string" || !value.trim())) {
        errors.push(`docs/${relativePath} front matter '${field}' must be a non-empty string.`);
      }
    }

    if (typeof parsed.data.id === "string" && parsed.data.id.includes("/")) {
      errors.push(`docs/${relativePath} front matter 'id' cannot include '/'.`);
    }

    if (
      parsed.data.parse_number_prefixes !== undefined &&
      typeof parsed.data.parse_number_prefixes !== "boolean"
    ) {
      errors.push(
        `docs/${relativePath} front matter 'parse_number_prefixes' must be a boolean.`
      );
    }
  }
}

async function validateMarkdownLinks(
  docsDir: string,
  errors: string[]
): Promise<void> {
  const files = await listFilesRecursive(docsDir, (filePath) =>
    /\.(md|mdx)$/u.test(filePath)
  );

  for (const filePath of files) {
    const raw = await readText(filePath);
    const searchableMarkdown = stripMarkdownCode(raw);
    const relativePath = path.relative(docsDir, filePath).replaceAll(path.sep, "/");
    const linkPattern = /!?\[[^\]]+\]\(([^)]+)\)/gu;

    for (const match of searchableMarkdown.matchAll(linkPattern)) {
      const linkTarget = parseMarkdownLinkTarget(match[1] ?? "");

      if (!linkTarget || isExternalOrAbsoluteLink(linkTarget)) {
        continue;
      }

      const rawTarget = linkTarget.split("#")[0]?.split("?")[0]?.trim();

      if (!rawTarget) {
        continue;
      }

      const targetPath = path.resolve(path.dirname(filePath), rawTarget);
      const candidates = [
        targetPath,
        `${targetPath}.md`,
        `${targetPath}.mdx`,
        path.join(targetPath, "index.md"),
        path.join(targetPath, "index.mdx")
      ];
      const exists = await Promise.any(
        candidates.map(async (candidate) => {
          if (await pathExists(candidate)) {
            return true;
          }

          throw new Error("missing");
        })
      ).catch(() => false);

      if (!exists) {
        errors.push(`docs/${relativePath} has a broken relative link: ${rawTarget}`);
      }
    }
  }
}

function stripMarkdownCode(markdown: string): string {
  const withoutFences = markdown.replace(
    /(^|\n)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2[ \t]*(?=\n|$)/gu,
    "\n"
  );

  return withoutFences.replace(/(`+)[\s\S]*?\1/gu, "");
}

function parseMarkdownLinkTarget(rawTarget: string): string {
  const trimmed = rawTarget.trim();

  if (trimmed.startsWith("<")) {
    const endIndex = trimmed.indexOf(">");
    return endIndex === -1 ? "" : trimmed.slice(1, endIndex).trim();
  }

  return trimmed.split(/\s+/u)[0] ?? "";
}

function isExternalOrAbsoluteLink(linkTarget: string): boolean {
  return (
    linkTarget.startsWith("#") ||
    linkTarget.startsWith("/") ||
    /^[a-z][a-z0-9+.-]*:/iu.test(linkTarget)
  );
}

function validateGeneratedArtifacts(
  config: DocwrightConfig,
  pages: Awaited<ReturnType<typeof collectDocsPages>>,
  errors: string[]
): void {
  if (!config.agent.llms) {
    return;
  }

  if (pages.length === 0) {
    errors.push("No docs pages were collected for generated agent artifacts.");
  }

  const llms = renderLlmsTxt(config, pages);

  if (!llms.startsWith(`# ${config.project.name}\n\n> `)) {
    errors.push("Generated llms.txt is malformed.");
  }
}

async function validateGeneratedArtifactsCurrent(
  rootDir: string,
  config: DocwrightConfig,
  errors: string[]
): Promise<void> {
  if (!config.agent.llms) {
    return;
  }

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "docwright-doctor-"));

  try {
    await generateAgentArtifacts({
      rootDir,
      outDir: tmpDir,
      config,
      includeMarkdownMirrors: false
    });

    const checks = ["llms.txt", "llms-full.txt", "docs-index.json"];

    for (const check of checks) {
      const expected = await readText(path.join(tmpDir, check));
      const actualPath = path.join(rootDir, check);

      if (!(await pathExists(actualPath))) {
        errors.push(`${check} is missing. Run create-docwright generate-agent-artifacts.`);
        continue;
      }

      const actual = await readText(actualPath);

      if (actual !== expected) {
        errors.push(`${check} is stale. Run create-docwright generate-agent-artifacts.`);
      }
    }
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

async function validateOpenWikiWorkflow(
  rootDir: string,
  errors: string[]
): Promise<void> {
  const workflowPath = path.join(rootDir, ".github/workflows/openwiki-update.yml");

  if (!(await pathExists(workflowPath))) {
    errors.push(
      "agent.openwiki is 'repo', so .github/workflows/openwiki-update.yml is required."
    );
    return;
  }

  const workflow = await readText(workflowPath);
  const requiredSnippets = [
    "pull-requests: write",
    "contents: write",
    "openwiki@0.0.2",
    "OPENROUTER_API_KEY is not configured",
    "persist-credentials: false",
    "steps.openwiki.outputs.ran == 'true'",
    "openwiki/**",
    "AGENTS.md",
    "CLAUDE.md"
  ];

  for (const snippet of requiredSnippets) {
    if (!workflow.includes(snippet)) {
      errors.push(`OpenWiki workflow must include '${snippet}'.`);
    }
  }

  if (/uses:\s+[^\s#]+@v\d+/u.test(workflow)) {
    errors.push("OpenWiki workflow actions must be pinned to full commit SHAs.");
  }
}

async function validateBuildOutputIfPresent(
  rootDir: string,
  config: DocwrightConfig,
  warnings: string[]
): Promise<void> {
  const buildDir = path.join(rootDir, "website/build");

  if (!(await pathExists(path.join(buildDir, "index.html")))) {
    warnings.push("website/build was not found; skipping built-site artifact checks.");
    return;
  }

  const expected = [
    "sitemap.xml",
    ...(config.agent.llms ? ["llms.txt", "llms-full.txt", "docs-index.json"] : [])
  ];

  for (const fileName of expected) {
    if (!(await pathExists(path.join(buildDir, fileName)))) {
      warnings.push(`website/build/${fileName} is missing.`);
    }
  }
}
