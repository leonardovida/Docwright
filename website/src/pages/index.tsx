// @docwright:managed
import Link from "@docusaurus/Link";
import Layout from "@theme/Layout";

const projectName = "Docwright";
const projectTagline = "Reusable Docusaurus defaults for OSS docs that work for humans and agents.";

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
