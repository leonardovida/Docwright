import { rm } from "node:fs/promises";
import path from "node:path";
import { DocwrightConfig } from "./config.js";
import { pathExists, readText, writeText } from "./fs.js";

export type ScaffoldOptions = {
  rootDir: string;
  config: DocwrightConfig;
  mode: "init" | "sync";
};

const MANAGED_MARKER = "@docwright:managed";
const DOCWRIGHT_PACKAGE = "docwright";
const DOCWRIGHT_VERSION = "^0.1.0";
const CREATE_DOCWRIGHT_PACKAGE = "create-docwright";
const CREATE_DOCWRIGHT_VERSION = "^0.1.0";

export async function scaffoldDocwright(options: ScaffoldOptions): Promise<string[]> {
  const changed: string[] = [];
  const useWorkspaceDependencies = await isDogfoodWorkspace(options.rootDir);

  await upsertRootPackageJson(
    options.rootDir,
    options.config,
    useWorkspaceDependencies,
    changed
  );
  await upsertPnpmWorkspace(options.rootDir, changed);

  await writeManaged(
    options.rootDir,
    "website/package.json",
    websitePackageJson(useWorkspaceDependencies ? "workspace:*" : DOCWRIGHT_VERSION),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    "website/docusaurus.config.ts",
    websiteDocusaurusConfig(),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    "website/sidebars.ts",
    websiteSidebars(),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    "website/src/css/custom.css",
    customCss(),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    "website/src/pages/index.tsx",
    homePage(options.config),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    "website/static/robots.txt",
    robotsTxt(options.config),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    "website/static/img/favicon.svg",
    faviconSvg(),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    "website/static/img/social-card.svg",
    socialCardSvg(options.config),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    "website/blog/.gitkeep",
    `# ${MANAGED_MARKER}\n`,
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    ".github/workflows/ci.yml",
    ciWorkflow(),
    options.mode,
    changed
  );
  await writeManaged(
    options.rootDir,
    ".github/workflows/deploy-docs.yml",
    deployWorkflow(),
    options.mode,
    changed
  );

  if (options.config.agent.openwiki === "repo") {
    await writeManaged(
      options.rootDir,
      ".github/workflows/openwiki-update.yml",
      openWikiWorkflow(),
      options.mode,
      changed
    );
  } else {
    await removeManaged(
      options.rootDir,
      ".github/workflows/openwiki-update.yml",
      changed
    );
  }

  if (options.mode === "init") {
    await writeIfMissing(
      options.rootDir,
      "docs/index.md",
      docsIndex(options.config),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/start-here/install.md",
      installDoc(options.config),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/start-here/quickstart.md",
      quickstartDoc(options.config),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/guides/adopt-in-repo.md",
      adoptDoc(options.config),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/guides/agent-exposure.md",
      agentExposureDoc(options.config),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/reference/configuration.md",
      configDoc(),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/reference/cli.md",
      cliDoc(),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/concepts/architecture.md",
      architectureDoc(),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/contributing/development.md",
      developmentDoc(),
      changed
    );
    await writeIfMissing(
      options.rootDir,
      "docs/for-agents.md",
      forAgentsDoc(options.config),
      changed
    );
  }

  await upsertAgentsBlock(options.rootDir, options.config, changed);

  return changed;
}

async function isDogfoodWorkspace(rootDir: string): Promise<boolean> {
  return (
    (await pathExists(path.join(rootDir, "packages/docwright/package.json"))) &&
    (await pathExists(path.join(rootDir, "packages/create-docwright/package.json")))
  );
}

async function upsertRootPackageJson(
  rootDir: string,
  config: DocwrightConfig,
  useWorkspaceDependencies: boolean,
  changed: string[]
): Promise<void> {
  const relativePath = "package.json";
  const filePath = path.join(rootDir, relativePath);
  const exists = await pathExists(filePath);
  const dependencyRange = useWorkspaceDependencies ? "workspace:*" : DOCWRIGHT_VERSION;
  const createDependencyRange = useWorkspaceDependencies
    ? "workspace:*"
    : CREATE_DOCWRIGHT_VERSION;
  const docwrightScripts = docwrightPackageScripts(useWorkspaceDependencies);
  const basePackage = exists
    ? parsePackageJson(await readText(filePath), relativePath)
    : {
        "//": MANAGED_MARKER,
        name: packageNameFromProject(config.site.projectName),
        version: "0.1.0",
        private: true,
        type: "module",
        packageManager: "pnpm@10.33.2"
      };

  const nextPackage = {
    ...basePackage,
    scripts: stringRecord(basePackage.scripts),
    devDependencies: stringRecord(basePackage.devDependencies)
  } as Record<string, unknown> & {
    scripts: Record<string, string>;
    devDependencies: Record<string, string>;
  };

  for (const [name, command] of Object.entries(docwrightScripts)) {
    nextPackage.scripts[name] = command;
  }

  if (!hasPackageDependency(nextPackage, DOCWRIGHT_PACKAGE)) {
    nextPackage.devDependencies[DOCWRIGHT_PACKAGE] = dependencyRange;
  }

  if (!hasPackageDependency(nextPackage, CREATE_DOCWRIGHT_PACKAGE)) {
    nextPackage.devDependencies[CREATE_DOCWRIGHT_PACKAGE] = createDependencyRange;
  }

  const next = `${JSON.stringify(nextPackage, null, 2)}\n`;

  if (!exists || (await readText(filePath)) !== next) {
    await writeText(filePath, next);
    changed.push(relativePath);
  }
}

function docwrightPackageScripts(useWorkspaceDependencies: boolean): Record<string, string> {
  const generateCommand = useWorkspaceDependencies
    ? "pnpm build:packages && node packages/create-docwright/dist/cli.js generate-agent-artifacts"
    : "create-docwright generate-agent-artifacts";
  const doctorCommand = useWorkspaceDependencies
    ? "pnpm build:packages && node packages/create-docwright/dist/cli.js doctor"
    : "create-docwright doctor";
  const buildCommand = useWorkspaceDependencies
    ? "pnpm build:packages && pnpm --filter docwright-website --fail-if-no-match build"
    : "pnpm --filter docwright-website --fail-if-no-match build";
  const startCommand = useWorkspaceDependencies
    ? "pnpm build:packages && pnpm --filter docwright-website --fail-if-no-match start"
    : "pnpm --filter docwright-website --fail-if-no-match start";

  return {
    "docwright:build": buildCommand,
    "docwright:start": startCommand,
    "docwright:serve": "pnpm --filter docwright-website --fail-if-no-match serve",
    "docwright:generate-agent-artifacts": generateCommand,
    "docwright:doctor": doctorCommand,
    "docwright:verify":
      "pnpm docwright:generate-agent-artifacts && pnpm docwright:doctor && pnpm docwright:build"
  };
}

async function upsertPnpmWorkspace(
  rootDir: string,
  changed: string[]
): Promise<void> {
  const relativePath = "pnpm-workspace.yaml";
  const filePath = path.join(rootDir, relativePath);

  if (!(await pathExists(filePath))) {
    await writeText(filePath, defaultPnpmWorkspace());
    changed.push(relativePath);
    return;
  }

  const current = await readText(filePath);

  const withWebsite = workspaceIncludesWebsite(current)
    ? current
    : current.includes("packages:")
    ? addWebsiteWorkspacePackage(current)
    : `${current.trimEnd()}\n\npackages:\n  - "website"\n`;
  const next = addPnpmBuildPolicy(withWebsite);

  if (next !== current) {
    await writeText(filePath, next.endsWith("\n") ? next : `${next}\n`);
    changed.push(relativePath);
  }
}

function workspaceIncludesWebsite(content: string): boolean {
  const inlineMatch = /^packages:\s*\[([^\]]*)\]\s*$/mu.exec(content);

  if (inlineMatch) {
    return inlineMatch[1]
      .split(",")
      .map((entry) => entry.trim().replace(/^["']|["']$/gu, ""))
      .includes("website");
  }

  const blockMatch = /^packages:\s*\n((?:^[ \t]+-\s*.*\n?)*)/mu.exec(content);

  if (!blockMatch) {
    return false;
  }

  return blockMatch[1]
    .split("\n")
    .map((line) => line.trim().replace(/^-\s*/u, "").replace(/^["']|["']$/gu, ""))
    .includes("website");
}

function addWebsiteWorkspacePackage(content: string): string {
  const inlineMatch = /(^packages:\s*)\[([^\]]*)\]/mu.exec(content);

  if (inlineMatch) {
    const entries = inlineMatch[2]
      .split(",")
      .map((entry) => entry.trim().replace(/^["']|["']$/gu, ""))
      .filter(Boolean);
    const uniqueEntries = ["website", ...entries.filter((entry) => entry !== "website")];
    const block = `packages:\n${uniqueEntries.map((entry) => `  - "${entry}"`).join("\n")}`;

    return content.replace(inlineMatch[0], block);
  }

  return content.replace(/packages:\s*\n/u, 'packages:\n  - "website"\n');
}

function defaultPnpmWorkspace(): string {
  return `# ${MANAGED_MARKER}
packages:
  - "website"

onlyBuiltDependencies:
  - core-js
allowBuilds:
  core-js: true

overrides:
  serialize-javascript: 7.0.5
  uuid: 11.1.1
`;
}

function addPnpmBuildPolicy(content: string): string {
  return upsertTopLevelMapValue(
    upsertTopLevelMapValue(
      upsertTopLevelMapBoolean(
        upsertTopLevelListItem(content, "onlyBuiltDependencies", "core-js"),
        "allowBuilds",
        "core-js",
        true
      ),
      "overrides",
      "serialize-javascript",
      "7.0.5"
    ),
    "overrides",
    "uuid",
    "11.1.1"
  );
}

function upsertTopLevelListItem(content: string, key: string, value: string): string {
  const inlinePattern = new RegExp(`^${escapeRegExp(key)}:\\s*\\[([^\\]]*)\\]\\s*$`, "mu");
  const inlineMatch = inlinePattern.exec(content);

  if (inlineMatch) {
    const values = inlineMatch[1]
      .split(",")
      .map((entry) => entry.trim().replace(/^["']|["']$/gu, ""))
      .filter(Boolean);

    if (values.includes(value)) {
      return content;
    }

    return content.replace(
      inlineMatch[0],
      `${key}:\n${[value, ...values].map((entry) => `  - ${entry}`).join("\n")}`
    );
  }

  const blockPattern = new RegExp(
    `(^${escapeRegExp(key)}:\\s*\\n)((?:^[ \\t]+-\\s*.*\\n?)*)`,
    "mu"
  );
  const blockMatch = blockPattern.exec(content);

  if (!blockMatch) {
    return `${content.trimEnd()}\n\n${key}:\n  - ${value}\n`;
  }

  if (new RegExp(`^[ \\t]+-\\s*["']?${escapeRegExp(value)}["']?\\s*$`, "mu").test(blockMatch[2])) {
    return content;
  }

  return content.replace(blockMatch[0], `${blockMatch[1]}  - ${value}\n${blockMatch[2]}`);
}

function upsertTopLevelMapBoolean(
  content: string,
  key: string,
  itemKey: string,
  value: boolean
): string {
  return upsertTopLevelMapValue(content, key, itemKey, value ? "true" : "false");
}

function upsertTopLevelMapValue(
  content: string,
  key: string,
  itemKey: string,
  value: string
): string {
  const blockPattern = new RegExp(
    `(^${escapeRegExp(key)}:\\s*\\n)((?:^[ \\t]+[^\\n]*\\n?)*)`,
    "mu"
  );
  const blockMatch = blockPattern.exec(content);

  if (!blockMatch) {
    return `${content.trimEnd()}\n\n${key}:\n  ${itemKey}: ${value}\n`;
  }

  const itemPattern = new RegExp(
    `^([ \\t]+${escapeRegExp(itemKey)}:\\s*).*$`,
    "mu"
  );

  if (itemPattern.test(blockMatch[2])) {
    const updatedBlock = blockMatch[2].replace(itemPattern, `$1${value}`);
    return content.replace(blockMatch[0], `${blockMatch[1]}${updatedBlock}`);
  }

  return content.replace(blockMatch[0], `${blockMatch[1]}  ${itemKey}: ${value}\n${blockMatch[2]}`);
}

function parsePackageJson(
  content: string,
  relativePath: string
): Record<string, unknown> {
  const parsed = JSON.parse(content) as unknown;

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${relativePath} must contain a JSON object.`);
  }

  return parsed as Record<string, unknown>;
}

function stringRecord(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string"
    )
  );
}

function hasPackageDependency(
  packageJson: Record<string, unknown>,
  packageName: string
): boolean {
  return [
    packageJson.dependencies,
    packageJson.devDependencies,
    packageJson.peerDependencies,
    packageJson.optionalDependencies
  ].some((dependencies) => packageName in stringRecord(dependencies));
}

export type DefaultConfigOptions = {
  owner?: string;
  repo?: string;
};

export function defaultConfigFile(
  projectName: string,
  options: DefaultConfigOptions = {}
): string {
  const projectIdentifier = options.repo ?? projectName;
  const title = titleCase(projectIdentifier);
  const projectSlug = packageNameFromProject(projectIdentifier);
  const owner = options.owner ?? "OWNER";
  const repo = options.repo ?? projectSlug;
  const values = {
    title: JSON.stringify(title),
    tagline: JSON.stringify(`Documentation for ${title}.`),
    repoUrl: JSON.stringify(`https://github.com/${owner}/${repo}`),
    docsUrl: JSON.stringify(`https://${owner}.github.io/${repo}`),
    owner: JSON.stringify(owner),
    repo: JSON.stringify(repo),
    baseUrl: JSON.stringify(`/${repo}/`),
    editUrl: JSON.stringify(`https://github.com/${owner}/${repo}/edit/main/`)
  };

  return `import { defineDocwrightConfig } from "docwright";

export default defineDocwrightConfig({
  project: {
    name: ${values.title},
    tagline: ${values.tagline},
    repoUrl: ${values.repoUrl},
    docsUrl: ${values.docsUrl},
    license: "MIT"
  },
  site: {
    organizationName: ${values.owner},
    projectName: ${values.repo},
    baseUrl: ${values.baseUrl},
    editUrl: ${values.editUrl}
  },
  search: {
    provider: "local"
  },
  agent: {
    llms: true,
    markdownMirrors: true,
    openwiki: "off"
  },
  docs: {
    versioning: "off",
    api: "none"
  }
});
`;
}

async function writeManaged(
  rootDir: string,
  relativePath: string,
  content: string,
  mode: "init" | "sync",
  changed: string[]
): Promise<void> {
  const filePath = path.join(rootDir, relativePath);
  const exists = await pathExists(filePath);

  if (exists) {
    const current = await readText(filePath);

    if (!current.includes(MANAGED_MARKER)) {
      if (mode === "init") {
        return;
      }

      throw new Error(
        `${relativePath} exists but is not managed by docwright; refusing to overwrite.`
      );
    }

    if (current === content) {
      return;
    }
  }

  await writeText(filePath, content);
  changed.push(relativePath);
}

async function removeManaged(
  rootDir: string,
  relativePath: string,
  changed: string[]
): Promise<void> {
  const filePath = path.join(rootDir, relativePath);

  if (!(await pathExists(filePath))) {
    return;
  }

  const current = await readText(filePath);

  if (!current.includes(MANAGED_MARKER)) {
    return;
  }

  await rm(filePath);
  changed.push(relativePath);
}

async function writeIfMissing(
  rootDir: string,
  relativePath: string,
  content: string,
  changed: string[]
): Promise<void> {
  const filePath = path.join(rootDir, relativePath);

  if (await pathExists(filePath)) {
    return;
  }

  await writeText(filePath, content);
  changed.push(relativePath);
}

async function upsertAgentsBlock(
  rootDir: string,
  config: DocwrightConfig,
  changed: string[]
): Promise<void> {
  const filePath = path.join(rootDir, "AGENTS.md");
  const hasOpenWikiQuickstart =
    config.agent.openwiki === "repo" &&
    (await pathExists(path.join(rootDir, "openwiki/quickstart.md")));
  const start = "<!-- docwright:start -->";
  const end = "<!-- docwright:end -->";
  const block = `${start}
## Docwright

Canonical documentation lives in \`docs/\`. Start with:

- [Docs overview](docs/index.md)
- [For agents](docs/for-agents.md)
- [LLM index](llms.txt)
- [Generated docs index](docs-index.json)
${hasOpenWikiQuickstart ? "- [OpenWiki quickstart](openwiki/quickstart.md)\n" : ""}
Run \`pnpm docwright:doctor\` before changing documentation infrastructure.
${end}`;
  const current = (await pathExists(filePath)) ? await readText(filePath) : "";
  const next = current.includes(start)
    ? current.replace(new RegExp(`${escapeRegExp(start)}[\\s\\S]*?${escapeRegExp(end)}`), block)
    : `${current.trim() ? `${current.trim()}\n\n` : ""}${block}\n`;

  if (next !== current) {
    await writeText(filePath, next.endsWith("\n") ? next : `${next}\n`);
    changed.push("AGENTS.md");
  }
}

function websitePackageJson(docwrightDependencyRange: string): string {
  return `{
  "//": "${MANAGED_MARKER}",
  "name": "docwright-website",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "build": "docusaurus build",
    "start": "docusaurus start",
    "serve": "docusaurus serve"
  },
  "dependencies": {
    "@docusaurus/core": "3.10.1",
    "@docusaurus/preset-classic": "3.10.1",
    "@docusaurus/theme-mermaid": "3.10.1",
    "@docusaurus/theme-search-algolia": "3.10.1",
    "@easyops-cn/docusaurus-search-local": "0.55.2",
    "@mermaid-js/layout-elk": "0.1.9",
    "@mdx-js/react": "3.1.1",
    "docwright": "${docwrightDependencyRange}",
    "react": "18.3.1",
    "react-dom": "18.3.1"
  },
  "devDependencies": {
    "@docusaurus/module-type-aliases": "3.10.1",
    "@docusaurus/tsconfig": "3.10.1",
    "typescript": "^5.7.2"
  }
}
`;
}

function websiteDocusaurusConfig(): string {
  return `// ${MANAGED_MARKER}
import config from "../docwright.config";
import { createDocwrightDocusaurusConfig } from "docwright/docusaurus";

export default createDocwrightDocusaurusConfig(config);
`;
}

function websiteSidebars(): string {
  return `// ${MANAGED_MARKER}
import { createDocwrightSidebars } from "docwright/docusaurus";

export default createDocwrightSidebars();
`;
}

function customCss(): string {
  return `/* ${MANAGED_MARKER} */
:root {
  --ifm-color-primary: #2f6f6d;
  --ifm-color-primary-dark: #2a6462;
  --ifm-color-primary-darker: #275e5c;
  --ifm-color-primary-darkest: #214d4c;
  --ifm-color-primary-light: #347a78;
  --ifm-color-primary-lighter: #377f7d;
  --ifm-color-primary-lightest: #40918e;
  --ifm-font-family-base: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --ifm-heading-font-weight: 720;
  --ifm-code-font-size: 0.92em;
  --ifm-border-radius: 8px;
}

html[data-theme="dark"] {
  --ifm-background-color: #111827;
  --ifm-navbar-background-color: #111827;
  --ifm-footer-background-color: #0b1220;
  --ifm-color-primary: #68c2bd;
  --ifm-color-primary-dark: #5db4af;
  --ifm-color-primary-darker: #55aaa5;
  --ifm-color-primary-darkest: #438c88;
  --ifm-color-primary-light: #75cbc6;
  --ifm-color-primary-lighter: #82d2cd;
  --ifm-color-primary-lightest: #96ddd8;
}

.docwright-home-intro {
  background: var(--ifm-color-emphasis-100);
  border-bottom: 1px solid var(--ifm-color-emphasis-200);
  padding: 4rem 0 3.5rem;
}

.docwright-home-intro h1 {
  font-size: 3.5rem;
  letter-spacing: 0;
  margin-bottom: 0.75rem;
}

.docwright-home-intro p {
  font-size: 1.2rem;
  max-width: 720px;
}

.button.button--primary {
  font-weight: 680;
}

html[data-theme="dark"] .button.button--primary {
  color: var(--ifm-background-color);
}

.docwright-home-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 1rem;
  margin-top: 1.5rem;
}

.docwright-home-section {
  border-top: 2px solid var(--ifm-color-primary);
  padding-top: 1rem;
}

.docwright-home-section h2 {
  font-size: 1.05rem;
  margin-bottom: 0.5rem;
}

@media (max-width: 640px) {
  .docwright-home-intro {
    padding: 2.75rem 0 2.5rem;
  }

  .docwright-home-intro h1 {
    font-size: 2.5rem;
  }
}
`;
}

function homePage(config: DocwrightConfig): string {
  const projectName = JSON.stringify(config.project.name);
  const projectTagline = JSON.stringify(config.project.tagline);

  return `// ${MANAGED_MARKER}
import Link from "@docusaurus/Link";
import Layout from "@theme/Layout";

const projectName = ${projectName};
const projectTagline = ${projectTagline};

const sections = [
  {
    title: "Start Here",
    body: "Install the project and complete a first working example."
  },
  {
    title: "Guides",
    body: "Follow task-oriented documentation for common project workflows."
  },
  {
    title: "For Agents",
    body: "Use llms.txt and docs-index.json to discover concise, machine-readable project context."
  }
];

export default function Home() {
  return (
    <Layout title={projectName} description={projectTagline}>
      <header className="docwright-home-intro">
        <div className="container">
          <h1>{projectName}</h1>
          <p>{projectTagline}</p>
          <div>
            <Link className="button button--primary button--lg" to="/docs/">
              Read the docs
            </Link>
          </div>
        </div>
      </header>
      <main className="container margin-vert--xl">
        <div className="docwright-home-grid">
          {sections.map((section) => (
            <section className="docwright-home-section" key={section.title}>
              <h2>{section.title}</h2>
              <p>{section.body}</p>
            </section>
          ))}
        </div>
      </main>
    </Layout>
  );
}
`;
}

function robotsTxt(config: DocwrightConfig): string {
  return `# ${MANAGED_MARKER}
User-agent: *
Allow: /

Sitemap: ${config.project.docsUrl}/sitemap.xml
`;
}

function faviconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <!-- ${MANAGED_MARKER} -->
  <rect width="64" height="64" rx="14" fill="#2f6f6d"/>
  <path d="M16 18h24a8 8 0 0 1 8 8v20H24a8 8 0 0 1-8-8V18Z" fill="#f8fafc"/>
  <path d="M25 27h15M25 35h10" stroke="#2f6f6d" stroke-width="4" stroke-linecap="round"/>
</svg>
`;
}

function socialCardSvg(config: DocwrightConfig): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <!-- ${MANAGED_MARKER} -->
  <rect width="1200" height="630" fill="#f7fbfb"/>
  <rect x="72" y="72" width="1056" height="486" rx="32" fill="#ffffff" stroke="#d8e7e3" stroke-width="3"/>
  <text x="128" y="250" fill="#17202a" font-family="Inter, system-ui, sans-serif" font-size="72" font-weight="760">${escapeXml(config.project.name)}</text>
  <text x="128" y="338" fill="#365150" font-family="Inter, system-ui, sans-serif" font-size="34">${escapeXml(config.project.tagline)}</text>
  <text x="128" y="458" fill="#2f6f6d" font-family="Inter, system-ui, sans-serif" font-size="30" font-weight="700">Docusaurus defaults for humans and agents</text>
</svg>
`;
}

function ciWorkflow(): string {
  return `# ${MANAGED_MARKER}
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@9c091bb21b7c1c1d1991bb908d89e4e9dddfe3e0 # v7
      - uses: pnpm/action-setup@0ebf47130e4866e96fce0953f49152a61190b271 # v6
      - uses: actions/setup-node@48b55a011bda9f5d6aeb4c2d9c7362e8dae4041e # v6
        with:
          node-version: "22"
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm docwright:verify
`;
}

function deployWorkflow(): string {
  return `# ${MANAGED_MARKER}
name: Deploy Docs

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@9c091bb21b7c1c1d1991bb908d89e4e9dddfe3e0 # v7
      - uses: pnpm/action-setup@0ebf47130e4866e96fce0953f49152a61190b271 # v6
      - uses: actions/setup-node@48b55a011bda9f5d6aeb4c2d9c7362e8dae4041e # v6
        with:
          node-version: "22"
          cache: pnpm
      - uses: actions/configure-pages@45bfe0192ca1faeb007ade9deae92b16b8254a0d # v6
        with:
          enablement: true
      - run: pnpm install --frozen-lockfile
      - run: pnpm docwright:verify
      - uses: actions/upload-pages-artifact@fc324d3547104276b827a68afc52ff2a11cc49c9 # v5
        with:
          path: website/build
  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - id: deployment
        uses: actions/deploy-pages@cd2ce8fcbc39b97be8ca5fce6e763baed58fa128 # v5
`;
}

function openWikiWorkflow(): string {
  return `# ${MANAGED_MARKER}
name: OpenWiki Update

on:
  workflow_dispatch:
  schedule:
    - cron: "0 8 * * *"

permissions:
  contents: write
  pull-requests: write

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@9c091bb21b7c1c1d1991bb908d89e4e9dddfe3e0 # v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@48b55a011bda9f5d6aeb4c2d9c7362e8dae4041e # v6
        with:
          node-version: "22"
      - name: Run OpenWiki
        id: openwiki
        run: |
          if [ -z "$OPENROUTER_API_KEY" ]; then
            echo "OPENROUTER_API_KEY is not configured; skipping OpenWiki update."
            echo "ran=false" >> "$GITHUB_OUTPUT"
            exit 0
          fi

          npx --yes openwiki@0.0.2 --update --print
          echo "ran=true" >> "$GITHUB_OUTPUT"
        env:
          OPENROUTER_API_KEY: \${{ secrets.OPENROUTER_API_KEY }}
          OPENWIKI_MODEL_ID: z-ai/glm-5.2
          LANGSMITH_API_KEY: \${{ secrets.LANGSMITH_API_KEY }}
          LANGCHAIN_PROJECT: openwiki
          LANGCHAIN_TRACING_V2: "true"
      - name: Create OpenWiki update pull request
        if: steps.openwiki.outputs.ran == 'true'
        uses: peter-evans/create-pull-request@22a9089034f40e5a961c8808d113e2c98fb63676 # v7
        with:
          add-paths: |
            openwiki/**
            AGENTS.md
            CLAUDE.md
          branch: openwiki/update
          commit-message: "docs: update OpenWiki"
          title: "docs: update OpenWiki"
          body: |
            Automated OpenWiki documentation update.

            This PR was generated by the scheduled OpenWiki workflow.
`;
}

function docsIndex(config: DocwrightConfig): string {
  const name = config.project.name;

  return `---
title: ${JSON.stringify(name)}
description: ${JSON.stringify(config.project.tagline)}
sidebar_position: 1
tags: [overview]
---

# ${name}

${config.project.tagline}

Use this site to install ${name}, complete a first workflow, find reference material, and understand how to contribute.

## Where To Start

- [Install ${name}](./start-here/install.md)
- [Complete the quickstart](./start-here/quickstart.md)
- [Maintain the documentation](./guides/adopt-in-repo.md)
- [Configure the documentation site](./reference/configuration.md)
- [Read the agent notes](./for-agents.md)

## Project

Source code, releases, and issue tracking are available in the [${name} repository](${config.project.repoUrl}).
`;
}

function installDoc(config: DocwrightConfig): string {
  return `---
title: Install
description: Install ${config.project.name} and verify the local setup.
sidebar_position: 2
tags: [install, pnpm]
---

# Install

Project-specific installation commands belong on this page. Until they are documented here, use the installation instructions in the [repository README](${config.project.repoUrl}#readme).

For documentation infrastructure work, use Node 22 and pnpm:

\`\`\`sh
pnpm install
pnpm docwright:verify
\`\`\`

The verify command regenerates agent artifacts, validates the repository with the doctor, and builds the Docusaurus site.

The documentation site is configured for ${config.project.docsUrl}.
`;
}

function quickstartDoc(config: DocwrightConfig): string {
  return `---
title: Quickstart
description: Create or refresh an OSS documentation site using create-docwright.
sidebar_position: 3
tags: [quickstart, cli]
---

# Quickstart

Run the scaffold command in an OSS repository:

\`\`\`sh
create-docwright init
\`\`\`

If the repository has a GitHub ` + "`origin`" + ` remote, the generated ` + "`docwright.config.ts`" + ` uses that owner and repository name. Otherwise, review the file and replace the owner, repository, and docs URL placeholders with real values.

Generate agent artifacts and validate the site:

\`\`\`sh
pnpm install
pnpm docwright:verify
\`\`\`

For ongoing updates, pull the newest ` + "`docwright`" + ` package and run:

\`\`\`sh
create-docwright sync
pnpm docwright:verify
\`\`\`

The command updates managed files in ` + "`website/`" + ` and ` + "`.github/workflows/`" + ` while preserving project-authored docs.

This repository uses the same flow for ${config.project.name}.
`;
}

function adoptDoc(config: DocwrightConfig): string {
  return `---
title: Adopt In A Repository
description: Add Docwright to an existing open source repository without replacing authored docs.
sidebar_position: 4
tags: [adoption, migration]
---

# Adopt In A Repository

Start by treating existing Markdown docs as source material, not disposable template output.

1. Add the workspace package or published dependency.
2. Run ` + "`create-docwright init`" + `.
3. Move or link the current documentation into ` + "`docs/`" + `.
4. Update ` + "`docwright.config.ts`" + ` with the real repository and Pages URLs.
5. Run ` + "`pnpm docwright:doctor`" + ` and fix missing front matter, unstable paths, and broken links.
6. Run ` + "`pnpm docwright:build`" + ` and inspect the generated site.

For a project already using Docusaurus, keep its authored pages and replace only infrastructure that is now managed by Docwright.
`;
}

function agentExposureDoc(config: DocwrightConfig): string {
  return `---
title: Agent Exposure
description: Explain the generated files that make the documentation easy for agents and LLM tools to consume.
sidebar_position: 5
tags: [agents, llms, geo]
---

# Agent Exposure

Docwright exposes the same documentation in formats optimized for different readers.

- ` + "`docs/`" + ` is the canonical human-authored source.
- ` + "`llms.txt`" + ` is the concise agent entrypoint.
- ` + "`llms-full.txt`" + ` is the complete public docs corpus in one Markdown file.
- ` + "`docs-index.json`" + ` is a structured page index for tools.
- Generated Markdown mirrors make the public Docusaurus site readable without HTML extraction.
- OpenWiki can add supplemental generated repository context under ` + "`openwiki/`" + ` when enabled.

OpenWiki is intentionally optional. It is useful for agents, but generated text should enter the repository through review PRs and should not replace curated docs.

This project currently ${config.agent.openwiki === "repo" ? "enables" : "does not enable"} the optional OpenWiki workflow.
`;
}

function configDoc(): string {
  return `---
title: Configuration
description: Reference for docwright.config.ts and the defineDocwrightConfig interface.
sidebar_position: 6
tags: [configuration, reference]
---

# Configuration

Each repository defines ` + "`docwright.config.ts`" + `:

\`\`\`ts
import { defineDocwrightConfig } from "docwright";

export default defineDocwrightConfig({
  project: { name, tagline, repoUrl, docsUrl, license },
  site: { organizationName, projectName, baseUrl, editUrl },
  search: { provider: "local" },
  agent: { llms: true, markdownMirrors: true, openwiki: "off" },
  docs: { versioning: "off", api: "none" }
});
\`\`\`

## Project

- ` + "`name`" + `: Display name and ` + "`llms.txt`" + ` heading.
- ` + "`tagline`" + `: Site description and agent summary.
- ` + "`repoUrl`" + `: Public repository URL.
- ` + "`docsUrl`" + `: Public docs base URL, including the GitHub Pages project path when needed.
- ` + "`license`" + `: License label shown in metadata and footer.

Public URLs must use HTTP or HTTPS without embedded credentials, query strings, or fragments. ` + "`site.baseUrl`" + ` must be a safe absolute path that starts and ends with ` + "`/`" + `.

## Search

Use ` + "`provider: \"local\"`" + ` for zero-credential search. Use ` + "`provider: \"algolia\"`" + ` only when ` + "`appId`" + `, ` + "`apiKey`" + `, and ` + "`indexName`" + ` are configured.

## Agent

Set ` + "`openwiki: \"repo\"`" + ` only when the repository should include the scheduled OpenWiki update workflow.
`;
}

function cliDoc(): string {
  return `---
title: CLI
description: Reference for create-docwright commands and their intended behavior.
sidebar_position: 7
tags: [cli, reference]
---

# CLI

` + "`create-docwright`" + ` provides four commands.

## init

Scaffolds ` + "`docs/`" + `, ` + "`website/`" + `, ` + "`AGENTS.md`" + `, root package scripts, workflows, generated root agent artifacts, and a starter ` + "`docwright.config.ts`" + ` when missing.

When the current repository has a GitHub ` + "`origin`" + ` remote, ` + "`init`" + ` uses that owner and repository name for the default repo, Pages, edit, and base URLs. Without a GitHub remote, it leaves ` + "`OWNER`" + ` placeholders and ` + "`doctor`" + ` reports warnings until they are replaced.

## sync

Updates managed shell files and workflows. It does not overwrite authored docs.

## doctor

Validates config, required front matter, stable docs paths, internal links, generated agent artifacts, search settings, and optional OpenWiki workflow rules.

## generate-agent-artifacts

Generates root ` + "`llms.txt`" + `, ` + "`llms-full.txt`" + `, and ` + "`docs-index.json`" + ` from the canonical ` + "`docs/`" + ` tree. The command does not write Markdown mirrors into source ` + "`docs/`" + `; the Docusaurus build emits public Markdown mirrors into ` + "`website/build/docs/`" + `.
`;
}

function architectureDoc(): string {
  return `---
title: Architecture
description: Explain how the Docwright toolkit separates authored docs from reusable infrastructure.
sidebar_position: 8
tags: [architecture, docusaurus]
---

# Architecture

Docwright separates repository-owned content from reusable infrastructure.

- ` + "`docs/`" + ` is owned by the consuming project.
- ` + "`website/`" + ` is the Docusaurus shell generated and synced by the toolkit.
- ` + "`packages/docwright`" + ` contains shared config, theme defaults, sidebar defaults, artifact generation, and validation.
- ` + "`packages/create-docwright`" + ` contains the CLI for scaffolding, syncing, doctor checks, and artifact generation.

This shape keeps documentation readable in GitHub, easy to publish through Docusaurus, and explicit for agents.

Generated files are reproducible from the docs tree. If a generated artifact is stale, the doctor reports it and the fix is to rerun the generator.
`;
}

function developmentDoc(): string {
  return `---
title: Development
description: Build, test, and verify the Docwright toolkit locally.
sidebar_position: 9
tags: [development, contributing]
---

# Development

Run the full docs verification command before changing documentation infrastructure:

\`\`\`sh
pnpm docwright:verify
\`\`\`

Focused docs commands:

\`\`\`sh
pnpm docwright:generate-agent-artifacts
pnpm docwright:doctor
pnpm docwright:build
\`\`\`

When changing generated output, update tests and regenerate the root artifacts.
`;
}

function forAgentsDoc(config: DocwrightConfig): string {
  return `---
title: For Agents
description: Operational source map and invariants for coding agents working in this repository.
sidebar_position: 10
tags: [agents, source-map]
---

# For Agents

Read this page before editing ${config.project.name} documentation or its publishing infrastructure.

## Source Map

- ` + "`docs/`" + ` is the canonical human-authored documentation.
- ` + "`docwright.config.ts`" + ` defines project, site, search, and agent settings.
- ` + "`website/`" + ` is managed Docusaurus shell infrastructure.
- ` + "`llms.txt`" + ` and ` + "`docs-index.json`" + ` are generated discovery entrypoints.
- ` + "`AGENTS.md`" + ` contains repository-level agent instructions.

## Invariants

- Do not make OpenWiki the source of truth for public docs.
- Do not overwrite project-authored docs during sync.
- Keep generated artifacts deterministic so stale checks are meaningful.
- Keep local search as the zero-credential default.
- Run ` + "`pnpm docwright:verify`" + ` before declaring documentation changes working.

## Current Project

${config.project.name} publishes docs at ${config.project.docsUrl}.
`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function titleCase(value: string): string {
  return value
    .split(/[-_\s]+/u)
    .filter(Boolean)
    .map((part) => `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`)
    .join(" ");
}

function packageNameFromProject(value: string): string {
  const slug = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .replace(/^[._]+/u, "");

  return slug || "docwright-site";
}
