import { defineDocwrightConfig } from "docwright";

export default defineDocwrightConfig({
  project: {
    name: "Docwright",
    tagline:
      "Reusable Docusaurus defaults for OSS docs that work for humans and agents.",
    repoUrl: "https://github.com/leonardovida/Docwright",
    docsUrl: "https://leonardovida.github.io/Docwright",
    license: "MIT"
  },
  site: {
    organizationName: "leonardovida",
    projectName: "Docwright",
    baseUrl: "/Docwright/",
    editUrl: "https://github.com/leonardovida/Docwright/edit/main/"
  },
  search: {
    provider: "local"
  },
  agent: {
    llms: true,
    markdownMirrors: true,
    openwiki: "repo"
  },
  docs: {
    versioning: "off",
    api: "none"
  }
});
