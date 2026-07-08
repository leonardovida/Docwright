export type ProjectConfig = {
  name: string;
  tagline: string;
  repoUrl: string;
  docsUrl: string;
  license: string;
};

export type SiteConfig = {
  organizationName: string;
  projectName: string;
  baseUrl: string;
  editUrl: string;
};

export type SearchConfig =
  | {
      provider: "local";
      algolia?: never;
    }
  | {
      provider: "algolia";
      algolia: {
        appId: string;
        apiKey: string;
        indexName: string;
      };
    };

export type AgentConfig = {
  llms: boolean;
  markdownMirrors: boolean;
  openwiki: "off" | "repo";
};

export type DocsConfig = {
  versioning: "off" | "docusaurus";
  api: "none" | "typedoc" | "openapi";
};

export type DocwrightConfig = {
  project: ProjectConfig;
  site: SiteConfig;
  search: SearchConfig;
  agent: AgentConfig;
  docs: DocsConfig;
};

export function defineDocwrightConfig(config: DocwrightConfig): DocwrightConfig {
  return normalizeDocwrightConfig(config);
}

export function normalizeDocwrightConfig(config: DocwrightConfig): DocwrightConfig {
  const docsUrl = stripTrailingSlash(config.project.docsUrl);
  const baseUrl = normalizeBaseUrl(config.site.baseUrl);

  return {
    ...config,
    project: {
      ...config.project,
      docsUrl
    },
    site: {
      ...config.site,
      baseUrl
    }
  };
}

export function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim();

  if (!trimmed.startsWith("/") || !trimmed.endsWith("/")) {
    throw new Error("site.baseUrl must start and end with '/'.");
  }

  return trimmed;
}

export function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export function joinUrl(baseUrl: string, path: string): string {
  const normalizedBase = stripTrailingSlash(baseUrl);
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  return `${normalizedBase}${normalizedPath}`;
}
