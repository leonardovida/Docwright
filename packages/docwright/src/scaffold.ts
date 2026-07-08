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
`;
}

function addPnpmBuildPolicy(content: string): string {
  return upsertTopLevelMapBoolean(
    upsertTopLevelListItem(content, "onlyBuiltDependencies", "core-js"),
    "allowBuilds",
    "core-js",
    true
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
  const blockPattern = new RegExp(
    `(^${escapeRegExp(key)}:\\s*\\n)((?:^[ \\t]+[^\\n]*\\n?)*)`,
    "mu"
  );
  const blockMatch = blockPattern.exec(content);
  const rendered = value ? "true" : "false";

  if (!blockMatch) {
    return `${content.trimEnd()}\n\n${key}:\n  ${itemKey}: ${rendered}\n`;
  }

  const itemPattern = new RegExp(
    `^([ \\t]+${escapeRegExp(itemKey)}:\\s*).*$`,
    "mu"
  );

  if (itemPattern.test(blockMatch[2])) {
    const updatedBlock = blockMatch[2].replace(itemPattern, `$1${rendered}`);
    return content.replace(blockMatch[0], `${blockMatch[1]}${updatedBlock}`);
  }

  return content.replace(blockMatch[0], `${blockMatch[1]}  ${itemKey}: ${rendered}\n${blockMatch[2]}`);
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

  return `import { defineDocwrightConfig } from "docwright";

export default defineDocwrightConfig({
  project: {
    name: "${title}",
    tagline: "Documentation for ${title}.",
    repoUrl: "https://github.com/${owner}/${repo}",
    docsUrl: "https://${owner}.github.io/${repo}",
    license: "MIT"
  },
  site: {
    organizationName: "${owner}",
    projectName: "${repo}",
    baseUrl: "/${repo}/",
    editUrl: "https://github.com/${owner}/${repo}/edit/main/"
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
    "@easyops-cn/docusaurus-search-local": "0.55.2",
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
}

.hero {
  background: linear-gradient(135deg, #f7fbfb 0%, #eef6f2 52%, #f7f2e8 100%);
  color: #17202a;
  padding: 5rem 0 4rem;
}

html[data-theme="dark"] .hero {
  background: linear-gradient(135deg, #0b1220 0%, #102729 54%, #202036 100%);
  color: #f8fafc;
}

.hero__title {
  letter-spacing: 0;
}

.button.button--primary {
  font-weight: 680;
}

.docwright-home-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 1rem;
  margin-top: 2rem;
}

.docwright-home-card {
  border: 1px solid var(--ifm-color-emphasis-200);
  border-radius: 8px;
  padding: 1.25rem;
  background: var(--ifm-card-background-color);
}

.docwright-home-card h2 {
  font-size: 1.05rem;
  margin-bottom: 0.5rem;
}
`;
}

function homePage(config: DocwrightConfig): string {
  return `// ${MANAGED_MARKER}
import Link from "@docusaurus/Link";
import Layout from "@theme/Layout";

const cards = [
  {
    title: "Reusable Defaults",
    body: "Shared Docusaurus configuration, style, search, metadata, workflows, and validation."
  },
  {
    title: "Agent-Readable Docs",
    body: "Generated llms.txt, llms-full.txt, Markdown mirrors, and docs-index.json from canonical docs."
  },
  {
    title: "Safe Sync",
    body: "Managed files update cleanly while repository-specific docs stay owned by each project."
  }
];

export default function Home() {
  return (
    <Layout title="${config.project.name}" description="${config.project.tagline}">
      <header className="hero">
        <div className="container">
          <h1 className="hero__title">${config.project.name}</h1>
          <p className="hero__subtitle">${config.project.tagline}</p>
          <div>
            <Link className="button button--primary button--lg" to="/docs/">
              Read the docs
            </Link>
          </div>
        </div>
      </header>
      <main className="container margin-vert--xl">
        <div className="docwright-home-grid">
          {cards.map((card) => (
            <section className="docwright-home-card" key={card.title}>
              <h2>{card.title}</h2>
              <p>{card.body}</p>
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
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v6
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
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v6
        with:
          node-version: "22"
          cache: pnpm
      - uses: actions/configure-pages@v6
        with:
          enablement: true
      - run: pnpm install --frozen-lockfile
      - run: pnpm docwright:verify
      - uses: actions/upload-pages-artifact@v5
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
        uses: actions/deploy-pages@v5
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
      - uses: actions/checkout@v7
        with:
          persist-credentials: true
      - uses: actions/setup-node@v6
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
        uses: peter-evans/create-pull-request@v7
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
  return `---
title: Docwright
description: Overview of the reusable OSS documentation toolkit and its default documentation architecture.
sidebar_position: 1
tags: [overview, docusaurus, agents]
---

# Docwright

Docwright gives open source repositories a shared documentation foundation built on Docusaurus. The goal is to keep each project focused on its own documentation while reusing strong defaults for navigation, style, search, SEO, generated agent artifacts, workflows, and validation.

Use this site to understand the template, adopt it in a repository, and maintain it safely across many projects.

## Where To Start

- [Install the toolkit](./start-here/install.md)
- [Create a docs site](./start-here/quickstart.md)
- [Adopt it in an existing repository](./guides/adopt-in-repo.md)
- [Configure project settings](./reference/configuration.md)
- [Read the agent notes](./for-agents.md)

## What It Provides

- A shared Docusaurus v3 configuration with local search by default.
- A syncable ` + "`website/`" + ` shell that keeps ` + "`docs/`" + ` as the canonical source.
- Generated ` + "`llms.txt`" + `, ` + "`llms-full.txt`" + `, Markdown mirrors, and ` + "`docs-index.json`" + `.
- Optional OpenWiki update workflow for supplemental generated agent context.
- CI validation for metadata, links, generated artifacts, and workflow rules.

## Current Dogfood Config

This repository publishes itself as ${config.project.name} at ${config.project.docsUrl}.
`;
}

function installDoc(config: DocwrightConfig): string {
  return `---
title: Install
description: Install the Docwright workspace dependencies and verify the local toolkit.
sidebar_position: 2
tags: [install, pnpm]
---

# Install

Use Node 22 and pnpm.

\`\`\`sh
pnpm install
pnpm docwright:verify
\`\`\`

The verify command regenerates agent artifacts, validates the repository with the doctor, and builds the Docusaurus site.

The dogfood site is configured for ${config.project.docsUrl}.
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

For a project already using Docusaurus, keep its authored pages and replace only infrastructure that is now managed by ${config.project.name}.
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

The dogfood config for ${config.project.name} enables OpenWiki as repository-local supplemental context.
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

Read this page before editing documentation infrastructure.

## Source Map

- ` + "`packages/docwright/src/config.ts`" + ` defines the public configuration shape.
- ` + "`packages/docwright/src/docusaurus.ts`" + ` turns that config into a Docusaurus site.
- ` + "`packages/docwright/src/agent-artifacts.ts`" + ` generates ` + "`llms.txt`" + `, ` + "`llms-full.txt`" + `, Markdown mirrors, and ` + "`docs-index.json`" + `.
- ` + "`packages/docwright/src/doctor.ts`" + ` validates docs metadata, links, generated artifacts, and workflows.
- ` + "`packages/create-docwright/src/cli.ts`" + ` exposes init, sync, doctor, and artifact commands.
- ` + "`docs/`" + ` is the canonical dogfood documentation.
- ` + "`website/`" + ` is generated/synced shell infrastructure.

## Invariants

- Do not make OpenWiki the source of truth for public docs.
- Do not overwrite project-authored docs during sync.
- Keep generated artifacts deterministic so stale checks are meaningful.
- Keep local search as the zero-credential default.
- Run ` + "`pnpm docwright:verify`" + ` before declaring documentation infrastructure working.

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
