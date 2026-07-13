import path from "node:path";
import matter from "gray-matter";
import { DocwrightConfig, joinUrl } from "./config.js";
import { listFilesRecursive, pathExists, readText, writeText } from "./fs.js";

export type DocsPage = {
  sourcePath: string;
  relativePath: string;
  mirrorPath: string;
  routePath: string;
  pageUrl: string;
  markdownUrl: string;
  title: string;
  description: string;
  tags: string[];
  sidebarPosition?: number;
  body: string;
};

export type AgentArtifactOptions = {
  rootDir: string;
  outDir?: string;
  config: DocwrightConfig;
  includeMarkdownMirrors?: boolean;
};

export type AgentArtifactResult = {
  pages: DocsPage[];
  files: string[];
};

const DOC_EXTENSIONS = new Set([".md", ".mdx"]);

export async function collectDocsPages(
  rootDir: string,
  config: DocwrightConfig
): Promise<DocsPage[]> {
  const docsDir = path.join(rootDir, "docs");

  if (!(await pathExists(docsDir))) {
    throw new Error(`Canonical docs directory not found: ${docsDir}`);
  }

  const files = await listFilesRecursive(docsDir, (filePath) => {
    const name = path.basename(filePath);
    return DOC_EXTENSIONS.has(path.extname(filePath)) && !name.startsWith("_");
  });

  const pages = await Promise.all(
    files.map(async (filePath) => {
      const raw = await readText(filePath);
      const parsed = matter(raw);
      const relativePath = path.relative(docsDir, filePath).replaceAll(path.sep, "/");
      const routePath = routePathForDoc(
        relativePath,
        parsed.data.slug,
        parsed.data.id,
        parsed.data.parse_number_prefixes
      );
      const mirrorPath = mirrorPathForDoc(relativePath);
      const title =
        stringFrontMatter(parsed.data.title) ??
        firstHeading(parsed.content) ??
        titleFromPath(relativePath);
      const description = stringFrontMatter(parsed.data.description) ?? "";
      const tags = arrayFrontMatter(parsed.data.tags);
      const sidebarPosition = numberFrontMatter(parsed.data.sidebar_position);
      const body = normalizeMarkdownBody(parsed.content, title, description);

      return {
        sourcePath: filePath,
        relativePath,
        mirrorPath,
        routePath,
        pageUrl: joinUrl(config.project.docsUrl, routePath),
        markdownUrl: joinUrl(config.project.docsUrl, mirrorPath),
        title,
        description,
        tags,
        sidebarPosition,
        body
      };
    })
  );

  assertUniquePagePaths(pages, "routePath", "public route");
  assertUniquePagePaths(pages, "mirrorPath", "Markdown mirror");

  return pages.sort(comparePages);
}

export async function generateAgentArtifacts(
  options: AgentArtifactOptions
): Promise<AgentArtifactResult> {
  const outDir = options.outDir ?? options.rootDir;
  const outDirIsRoot = path.resolve(outDir) === path.resolve(options.rootDir);
  const includeMarkdownMirrors =
    options.includeMarkdownMirrors ??
    (!outDirIsRoot && options.config.agent.markdownMirrors);

  if (includeMarkdownMirrors && outDirIsRoot) {
    throw new Error(
      "Markdown mirrors cannot be generated into rootDir because they would overwrite docs/. Pass a separate outDir."
    );
  }
  const pages = await collectDocsPages(options.rootDir, options.config);
  const includeOpenWikiQuickstart =
    options.config.agent.openwiki === "repo" &&
    (await pathExists(path.join(options.rootDir, "openwiki/quickstart.md")));
  const files: string[] = [];

  if (options.config.agent.llms) {
    const llmsPath = path.join(outDir, "llms.txt");
    const llmsFullPath = path.join(outDir, "llms-full.txt");
    const indexPath = path.join(outDir, "docs-index.json");

    await writeText(
      llmsPath,
      renderLlmsTxt(options.config, pages, { includeOpenWikiQuickstart })
    );
    await writeText(llmsFullPath, renderLlmsFullTxt(options.config, pages));
    await writeText(indexPath, renderDocsIndex(options.config, pages));
    files.push(llmsPath, llmsFullPath, indexPath);
  }

  if (includeMarkdownMirrors) {
    for (const page of pages) {
      const mirrorFile = path.join(outDir, page.mirrorPath);
      await writeText(mirrorFile, `${page.body.trim()}\n`);
      files.push(mirrorFile);
    }
  }

  if (includeOpenWikiQuickstart && !outDirIsRoot) {
    const openWikiSource = path.join(options.rootDir, "openwiki/quickstart.md");
    const openWikiOutput = path.join(outDir, "openwiki/quickstart.md");
    await writeText(openWikiOutput, await readText(openWikiSource));
    files.push(openWikiOutput);
  }

  return { pages, files };
}

export function renderLlmsTxt(
  config: DocwrightConfig,
  pages: DocsPage[],
  options: { includeOpenWikiQuickstart?: boolean } = {}
): string {
  const lines = [
    `# ${config.project.name}`,
    "",
    `> ${config.project.tagline}`,
    "",
    config.agent.markdownMirrors
      ? "This file is a curated index for agents and LLM-backed tools. The human-authored docs live in `docs/`; generated Markdown mirrors are available at the linked `.md` URLs."
      : "This file is a curated index for agents and LLM-backed tools. The human-authored docs live in `docs/`; the links below point to the public documentation pages.",
    "",
    "## Docs",
    "",
    ...pages.map(
      (page) =>
        `- [${page.title}](${config.agent.markdownMirrors ? page.markdownUrl : page.pageUrl}): ${page.description || "Documentation page."}`
    )
  ];

  if (options.includeOpenWikiQuickstart) {
    lines.push(
      "",
      "## Optional",
      "",
      `- [OpenWiki quickstart](${joinUrl(
        config.project.docsUrl,
        "/openwiki/quickstart.md"
      )}): Supplemental generated repository context for coding agents.`
    );
  }

  return `${lines.join("\n").trim()}\n`;
}

export function renderLlmsFullTxt(
  config: DocwrightConfig,
  pages: DocsPage[]
): string {
  const pageContent = pages
    .map((page) => {
      const sourceLine = `Source: ${config.agent.markdownMirrors ? page.markdownUrl : page.pageUrl}`;
      return `${sourceLine}\n\n${page.body.trim()}`;
    })
    .join("\n\n---\n\n");

  return `# ${config.project.name}\n\n> ${config.project.tagline}\n\nThis file contains the full public documentation corpus as Markdown for agent and LLM use.\n\n${pageContent}\n`;
}

export function renderDocsIndex(
  config: DocwrightConfig,
  pages: DocsPage[]
): string {
  const payload = {
    schemaVersion: 1,
    project: {
      name: config.project.name,
      tagline: config.project.tagline,
      repoUrl: config.project.repoUrl,
      docsUrl: config.project.docsUrl,
      license: config.project.license
    },
    artifacts: {
      llms: config.agent.llms,
      markdownMirrors: config.agent.markdownMirrors,
      openwiki: config.agent.openwiki
    },
    pages: pages.map((page) => ({
      title: page.title,
      description: page.description,
      sourcePath: `docs/${page.relativePath}`,
      routePath: page.routePath,
      url: page.pageUrl,
      ...(config.agent.markdownMirrors
        ? {
            markdownPath: page.mirrorPath,
            markdownUrl: page.markdownUrl
          }
        : {}),
      tags: page.tags
    }))
  };

  return `${JSON.stringify(payload, null, 2)}\n`;
}

function comparePages(left: DocsPage, right: DocsPage): number {
  const leftPosition = left.sidebarPosition ?? Number.MAX_SAFE_INTEGER;
  const rightPosition = right.sidebarPosition ?? Number.MAX_SAFE_INTEGER;

  if (leftPosition !== rightPosition) {
    return leftPosition - rightPosition;
  }

  return left.relativePath.localeCompare(right.relativePath);
}

function routePathForDoc(
  relativePath: string,
  slug: unknown,
  id: unknown,
  parseNumberPrefixes: unknown
): string {
  const sourcePath = relativePath.replaceAll("\\", "/");
  const sourceDir = path.posix.dirname(sourcePath);
  const sourceFileName = path.posix.basename(sourcePath, path.posix.extname(sourcePath));
  const shouldParseNumberPrefixes = parseNumberPrefixes !== false;
  const baseId =
    stringFrontMatter(id) ??
    (shouldParseNumberPrefixes
      ? stripNumberPrefix(sourceFileName)
      : sourceFileName);

  if (baseId.includes("/")) {
    throw new Error(`Document id "${baseId}" cannot include '/': docs/${relativePath}`);
  }

  const frontMatterSlug = stringFrontMatter(slug);
  let docSlug: string;

  if (frontMatterSlug?.startsWith("/")) {
    docSlug = frontMatterSlug;
  } else {
    const routeDir =
      sourceDir === "."
        ? "/"
        : `/${
            shouldParseNumberPrefixes
              ? sourceDir.split("/").map(stripNumberPrefix).join("/")
              : sourceDir
          }/`;

    if (!frontMatterSlug && isCategoryIndex(sourceFileName, sourceDir)) {
      docSlug = routeDir;
    } else {
      docSlug = resolveRoutePath(frontMatterSlug ?? baseId, routeDir);
    }
  }

  return normalizeRoutePath(`/docs/${docSlug}`);
}

function mirrorPathForDoc(relativePath: string): string {
  return `docs/${relativePath.replace(/\.(md|mdx)$/u, ".md")}`;
}

function normalizeRoutePath(routePath: string): string {
  return routePath.replaceAll(/\/+/gu, "/").replace(/\/$/u, "");
}

function resolveRoutePath(value: string, directory: string): string {
  const resolved = new URL(value, `https://docwright.invalid${directory}`).pathname;
  return resolved;
}

function isCategoryIndex(fileName: string, sourceDir: string): boolean {
  const parentDirectory =
    sourceDir === "." ? undefined : path.posix.basename(sourceDir).toLowerCase();

  return ["index", "readme", parentDirectory].includes(fileName.toLowerCase());
}

function stripNumberPrefix(value: string): string {
  if (/^\d+[-_.]\d+/u.test(value)) {
    return value;
  }

  return /^(?<prefix>\d+)\s*[-_.]+\s*(?<suffix>[^-_.\s].*)$/u.exec(value)?.groups
    ?.suffix ?? value;
}

function assertUniquePagePaths(
  pages: DocsPage[],
  field: "routePath" | "mirrorPath",
  label: string
): void {
  const sourcesByPath = new Map<string, string>();

  for (const page of pages) {
    const existingSource = sourcesByPath.get(page[field]);

    if (existingSource) {
      throw new Error(
        `Duplicate ${label} '${page[field]}' generated by docs/${existingSource} and docs/${page.relativePath}.`
      );
    }

    sourcesByPath.set(page[field], page.relativePath);
  }
}

function stringFrontMatter(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function numberFrontMatter(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

function arrayFrontMatter(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function firstHeading(content: string): string | undefined {
  const match = /^#\s+(.+)$/mu.exec(content);
  return match?.[1]?.trim();
}

function titleFromPath(relativePath: string): string {
  const base = path.basename(relativePath, path.extname(relativePath));
  return base
    .split(/[-_]/u)
    .filter(Boolean)
    .map((part) => `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`)
    .join(" ");
}

function normalizeMarkdownBody(
  content: string,
  title: string,
  description: string
): string {
  const withoutMdxImports = stripTopLevelMdxStatements(content).trim();
  const hasH1 = /^#\s+/mu.test(withoutMdxImports);
  const prelude = [`# ${title}`];

  if (description) {
    prelude.push("", `> ${description}`);
  }

  if (hasH1) {
    return injectDescriptionAfterH1(withoutMdxImports, description);
  }

  return `${prelude.join("\n")}\n\n${withoutMdxImports}`.trim();
}

function stripTopLevelMdxStatements(content: string): string {
  const lines = content.split("\n");
  let fence: { marker: string; length: number } | undefined;
  let mdxStatement: string[] | undefined;
  const output: string[] = [];

  for (const line of lines) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/u.exec(line);

    if (fenceMatch) {
      const sequence = fenceMatch[1];
      const marker = sequence[0] ?? "";

      if (!fence) {
        fence = { marker, length: sequence.length };
      } else if (marker === fence.marker && sequence.length >= fence.length) {
        fence = undefined;
      }

      output.push(line);
      continue;
    }

    if (fence) {
      output.push(line);
      continue;
    }

    if (mdxStatement) {
      mdxStatement.push(line);

      if (isCompleteMdxStatement(mdxStatement.join("\n"))) {
        mdxStatement = undefined;
      }

      continue;
    }

    if (/^\s*(import|export)\s/u.test(line)) {
      mdxStatement = [line];

      if (isCompleteMdxStatement(line)) {
        mdxStatement = undefined;
      }

      continue;
    }

    output.push(line);
  }

  return output.join("\n");
}

function isCompleteMdxStatement(statement: string): boolean {
  if (statement.trimEnd().endsWith(";")) {
    return true;
  }

  let curly = 0;
  let square = 0;
  let round = 0;
  let quote: "'" | '"' | "`" | undefined;
  let escaped = false;

  for (const character of statement) {
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === quote) {
        quote = undefined;
      }

      continue;
    }

    if (character === "'" || character === '"' || character === "`") {
      quote = character;
    } else if (character === "{") {
      curly += 1;
    } else if (character === "}") {
      curly -= 1;
    } else if (character === "[") {
      square += 1;
    } else if (character === "]") {
      square -= 1;
    } else if (character === "(") {
      round += 1;
    } else if (character === ")") {
      round -= 1;
    }
  }

  return !quote && curly <= 0 && square <= 0 && round <= 0;
}

function injectDescriptionAfterH1(content: string, description: string): string {
  if (!description) {
    return content;
  }

  const lines = content.split("\n");
  const h1Index = lines.findIndex((line) => /^#\s+/u.test(line));

  if (h1Index === -1) {
    return content;
  }

  const following = lines.slice(h1Index + 1, h1Index + 4).join("\n");

  if (following.includes(description)) {
    return content;
  }

  lines.splice(h1Index + 1, 0, "", `> ${description}`);
  return lines.join("\n").trim();
}
