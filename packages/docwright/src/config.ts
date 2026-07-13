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
  const errors = getDocwrightConfigErrors(config);

  if (errors.length > 0) {
    throw new Error(`Invalid Docwright config:\n- ${errors.join("\n- ")}`);
  }

  const docsUrl = stripTrailingSlash(config.project.docsUrl.trim());
  const baseUrl = normalizeBaseUrl(config.site.baseUrl);

  return {
    ...config,
    project: {
      ...config.project,
      name: config.project.name.trim(),
      tagline: config.project.tagline.trim(),
      repoUrl: stripTrailingSlash(config.project.repoUrl.trim()),
      docsUrl,
      license: config.project.license.trim()
    },
    site: {
      ...config.site,
      organizationName: config.site.organizationName.trim(),
      projectName: config.site.projectName.trim(),
      editUrl: config.site.editUrl.trim(),
      baseUrl
    },
    search:
      config.search.provider === "algolia"
        ? {
            provider: "algolia",
            algolia: {
              appId: config.search.algolia.appId.trim(),
              apiKey: config.search.algolia.apiKey.trim(),
              indexName: config.search.algolia.indexName.trim()
            }
          }
        : { provider: "local" }
  };
}

export function getDocwrightConfigErrors(config: unknown): string[] {
  if (!isRecord(config)) {
    return ["config must export an object."];
  }

  const errors: string[] = [];
  const project = requiredRecord(config, "project", errors);
  const site = requiredRecord(config, "site", errors);
  const search = requiredRecord(config, "search", errors);
  const agent = requiredRecord(config, "agent", errors);
  const docs = requiredRecord(config, "docs", errors);

  for (const field of ["name", "tagline", "repoUrl", "docsUrl", "license"]) {
    requiredString(project, `project.${field}`, field, errors);
  }

  for (const field of ["organizationName", "projectName", "baseUrl", "editUrl"]) {
    requiredString(site, `site.${field}`, field, errors);
  }

  for (const [field, value] of [
    ["project.repoUrl", project?.repoUrl],
    ["project.docsUrl", project?.docsUrl],
    ["site.editUrl", site?.editUrl]
  ] as const) {
    if (typeof value === "string" && value.trim() && !isHttpUrl(value)) {
      errors.push(`${field} must be an absolute http(s) URL.`);
    } else if (typeof value === "string" && value.trim()) {
      const url = new URL(value);

      if (url.username || url.password) {
        errors.push(`${field} must not include URL credentials.`);
      }

      if (url.search || url.hash) {
        errors.push(`${field} must not include a query string or fragment.`);
      }
    }
  }

  if (typeof site?.baseUrl === "string" && site.baseUrl.trim()) {
    const baseUrl = site.baseUrl.trim();

    if (!baseUrl.startsWith("/") || !baseUrl.endsWith("/")) {
      errors.push("site.baseUrl must start and end with '/'.");
    } else if (
      baseUrl.startsWith("//") ||
      baseUrl.includes("\\") ||
      /[?#\s]/u.test(baseUrl) ||
      baseUrl.split("/").some((segment) => segment === "." || segment === "..")
    ) {
      errors.push("site.baseUrl must be a safe absolute URL path.");
    }
  }

  const searchProvider = search?.provider;
  if (search && searchProvider !== "local" && searchProvider !== "algolia") {
    errors.push("search.provider must be 'local' or 'algolia'.");
  } else if (searchProvider === "algolia") {
    const algolia = requiredRecord(search, "algolia", errors, "search.algolia");

    for (const field of ["appId", "apiKey", "indexName"]) {
      requiredString(algolia, `search.algolia.${field}`, field, errors);
    }
  }

  requiredBoolean(agent, "agent.llms", "llms", errors);
  requiredBoolean(agent, "agent.markdownMirrors", "markdownMirrors", errors);
  requiredEnum(agent, "agent.openwiki", "openwiki", ["off", "repo"], errors);
  requiredEnum(docs, "docs.versioning", "versioning", ["off", "docusaurus"], errors);
  requiredEnum(docs, "docs.api", "api", ["none", "typedoc", "openapi"], errors);

  return errors;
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

function requiredRecord(
  parent: Record<string, unknown> | undefined,
  key: string,
  errors: string[],
  field = key
): Record<string, unknown> | undefined {
  const value = parent?.[key];

  if (!isRecord(value)) {
    errors.push(`${field} must be an object.`);
    return undefined;
  }

  return value;
}

function requiredString(
  parent: Record<string, unknown> | undefined,
  field: string,
  key: string,
  errors: string[]
): void {
  if (!parent) {
    return;
  }

  const value = parent?.[key];

  if (typeof value !== "string" || !value.trim()) {
    errors.push(`${field} must be a non-empty string.`);
  }
}

function requiredBoolean(
  parent: Record<string, unknown> | undefined,
  field: string,
  key: string,
  errors: string[]
): void {
  if (!parent) {
    return;
  }

  if (typeof parent?.[key] !== "boolean") {
    errors.push(`${field} must be a boolean.`);
  }
}

function requiredEnum(
  parent: Record<string, unknown> | undefined,
  field: string,
  key: string,
  values: readonly string[],
  errors: string[]
): void {
  if (!parent) {
    return;
  }

  if (!values.includes(parent?.[key] as string)) {
    errors.push(`${field} must be one of: ${values.join(", ")}.`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
