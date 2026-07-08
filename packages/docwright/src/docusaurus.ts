import path from "node:path";
import type { Config, LoadContext, Plugin } from "@docusaurus/types";
import { generateAgentArtifacts } from "./agent-artifacts.js";
import { DocwrightConfig } from "./config.js";

export function createDocwrightDocusaurusConfig(config: DocwrightConfig): Config {
  const algolia =
    config.search.provider === "algolia"
      ? {
          appId: config.search.algolia.appId,
          apiKey: config.search.algolia.apiKey,
          indexName: config.search.algolia.indexName,
          contextualSearch: true,
          searchPagePath: "search"
        }
      : undefined;

  const plugins = [
    docwrightArtifactsPlugin(config),
    [
      "docusaurus-plugin-llms",
      {
        docsDir: "../docs",
        generateLLMsTxt: true,
        generateLLMsFullTxt: true,
        llmsTxtFilename: "llms-community.txt",
        llmsFullTxtFilename: "llms-community-full.txt",
        generateMarkdownFiles: false,
        includeBlog: false,
        preserveDirectoryStructure: true,
        excludeImports: true,
        removeDuplicateHeadings: true,
        title: config.project.name,
        description: config.project.tagline,
        logLevel: "quiet"
      }
    ],
    ...(config.search.provider === "local"
      ? [
          [
            "@easyops-cn/docusaurus-search-local",
            {
              hashed: true,
              indexDocs: true,
              indexPages: true,
              docsRouteBasePath: "/docs",
              language: ["en"]
            }
          ]
        ]
      : [])
  ] as Config["plugins"];

  return {
    title: config.project.name,
    tagline: config.project.tagline,
    url: docusaurusUrl(config),
    baseUrl: config.site.baseUrl,
    organizationName: config.site.organizationName,
    projectName: config.site.projectName,
    trailingSlash: false,
    onBrokenLinks: "throw",
    favicon: "img/favicon.svg",
    markdown: {
      format: "detect",
      mermaid: true,
      hooks: {
        onBrokenMarkdownLinks: "throw",
        onBrokenMarkdownImages: "throw"
      }
    },
    staticDirectories: ["static"],
    presets: [
      [
        "classic",
        {
          docs: {
            path: "../docs",
            routeBasePath: "docs",
            sidebarPath: "./sidebars.ts",
            editUrl: config.site.editUrl,
            showLastUpdateAuthor: false,
            showLastUpdateTime: false
          },
          blog: false,
          pages: {
            path: "src/pages"
          },
          theme: {
            customCss: "./src/css/custom.css"
          },
          sitemap: {
            filename: "sitemap.xml",
            changefreq: "weekly",
            priority: 0.7,
            lastmod: null
          }
        }
      ]
    ],
    plugins,
    themeConfig: {
      image: "img/social-card.svg",
      metadata: [
        {
          name: "keywords",
          content: "Docusaurus, OSS docs, agents, llms.txt, documentation"
        },
        {
          name: "robots",
          content: "index,follow"
        }
      ],
      algolia,
      navbar: {
        title: config.project.name,
        logo: {
          alt: `${config.project.name} logo`,
          src: "img/favicon.svg"
        },
        items: [
          {
            type: "docSidebar",
            sidebarId: "docsSidebar",
            position: "left",
            label: "Docs"
          },
          {
            href: config.project.repoUrl,
            label: "GitHub",
            position: "right"
          }
        ]
      },
      footer: {
        style: "dark",
        links: [
          {
            title: "Docs",
            items: [
              { label: "Overview", to: "/docs/" },
              { label: "Quickstart", to: "/docs/start-here/quickstart" },
              { label: "Configuration", to: "/docs/reference/configuration" }
            ]
          },
          {
            title: "Agents",
            items: [
              { label: "For agents", to: "/docs/for-agents" },
              { label: "llms.txt", href: `${config.project.docsUrl}/llms.txt` },
              {
                label: "docs-index.json",
                href: `${config.project.docsUrl}/docs-index.json`
              }
            ]
          },
          {
            title: "Project",
            items: [
              { label: "GitHub", href: config.project.repoUrl },
              { label: config.project.license, href: `${config.project.repoUrl}/blob/main/LICENSE` }
            ]
          }
        ],
        copyright: `Built with Docwright. Released under ${config.project.license}.`
      },
      prism: {
        additionalLanguages: ["bash", "json", "yaml"]
      }
    }
  };
}

function docusaurusUrl(config: DocwrightConfig): string {
  const docsUrl = new URL(config.project.docsUrl);
  const basePath = config.site.baseUrl.replace(/\/$/u, "");

  if (basePath && docsUrl.pathname.endsWith(basePath)) {
    docsUrl.pathname = docsUrl.pathname.slice(0, -basePath.length) || "/";
  }

  docsUrl.search = "";
  docsUrl.hash = "";

  return docsUrl.toString().replace(/\/$/u, "");
}

export function createDocwrightSidebars() {
  return {
    docsSidebar: [
      "index",
      {
        type: "category",
        label: "Start Here",
        items: ["start-here/install", "start-here/quickstart"]
      },
      {
        type: "category",
        label: "Guides",
        items: ["guides/adopt-in-repo", "guides/agent-exposure"]
      },
      {
        type: "category",
        label: "Reference",
        items: ["reference/configuration", "reference/cli"]
      },
      {
        type: "category",
        label: "Concepts",
        items: ["concepts/architecture"]
      },
      {
        type: "category",
        label: "Contributing",
        items: ["contributing/development"]
      },
      "for-agents"
    ]
  };
}

function docwrightArtifactsPlugin(config: DocwrightConfig) {
  return function docwrightAgentArtifactsPlugin(_context: LoadContext): Plugin {
    return {
    name: "docwright-agent-artifacts",
    async postBuild({ outDir, siteDir }) {
      const rootDir = path.resolve(siteDir, "..");
      await generateAgentArtifacts({
        rootDir,
        outDir,
        config,
        includeMarkdownMirrors: config.agent.markdownMirrors
      });
    }
  };
  };
}
