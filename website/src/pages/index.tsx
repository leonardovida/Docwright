// @docwright:managed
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
    <Layout title="Docwright" description="Reusable Docusaurus defaults for OSS docs that work for humans and agents.">
      <header className="hero">
        <div className="container">
          <h1 className="hero__title">Docwright</h1>
          <p className="hero__subtitle">Reusable Docusaurus defaults for OSS docs that work for humans and agents.</p>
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
