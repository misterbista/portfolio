import { CopyEmail } from "./copy-email";
import Link from "next/link";
import { siteConfig } from "./site-config";
import { ThemeToggle } from "./theme-toggle";
import { StoryStage } from "./story-stage";
import { Horizon } from "./horizon";
import { MobileMasthead } from "./mobile-masthead";
import { AmbientDither } from "./ambient-dither";

const profileJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${siteConfig.url}/#website`,
      url: siteConfig.url,
      name: siteConfig.name,
      description: siteConfig.description,
      inLanguage: "en",
      publisher: { "@id": `${siteConfig.url}/#person` },
    },
    {
      "@type": "ProfilePage",
      "@id": `${siteConfig.url}/#profile-page`,
      url: siteConfig.url,
      name: siteConfig.title,
      description: siteConfig.description,
      inLanguage: "en",
      isPartOf: { "@id": `${siteConfig.url}/#website` },
      mainEntity: {
        "@type": "Person",
        "@id": `${siteConfig.url}/#person`,
        name: siteConfig.name,
        url: siteConfig.url,
        jobTitle: siteConfig.role,
        description: siteConfig.description,
        email: `mailto:${siteConfig.email}`,
        address: {
          "@type": "PostalAddress",
          addressLocality: "Kathmandu",
          addressCountry: "NP",
        },
        sameAs: [siteConfig.links.linkedin, siteConfig.links.github],
        knowsAbout: siteConfig.expertise,
      },
    },
  ],
};

export default function Home() {
  return (
    <main className="story-shell">
      <MobileMasthead />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(profileJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <a className="skip-link" href="#story-content">
        Skip to story
      </a>
      <article className="story" id="top">
        <nav className="masthead" aria-label="Personal navigation">
          <Link
            className="masthead__identity"
            href="/"
            aria-label="Piyushraj Bista, home"
            aria-current="page"
          >
            <strong>Piyushraj Bista</strong>
            <span>Full Stack Developer · Kathmandu, Nepal</span>
          </Link>

          <div className="masthead__actions">
            <a className="text-link" href="/resume.pdf" download>
              Résumé <span aria-hidden="true">↓</span>
            </a>
            <ThemeToggle />
          </div>
        </nav>

        <div className="story-body">
          <div className="story-text">
            <AmbientDither />
            <header className="story-header" id="story-content">
              <h1>Behind the<br />screen<span className="title-period">.</span></h1>
              <div className="story-header__intro">
                <p className="story-header__lead">
                  I’m Piyushraj, a full-stack software engineer in Kathmandu.
                </p>
                <p>
                  I build web and mobile apps for aged care and NDIS providers.
                  I specialise in React, TypeScript, C# and .NET.
                </p>
                <div className="intro-links">
                  <a className="contact-link" href="#chapter-beginning">My story <span aria-hidden="true">↓</span></a>
                  <a className="text-link" href="#contact">Contact</a>
                </div>
              </div>
            </header>

            <section className="story-section" id="chapter-beginning" aria-labelledby="beginning">
              <h2 id="beginning">My first request.</h2>
              <div className="story-section__body">
                <p>
                  As a backend intern at <strong data-focus="0">Citytech Global</strong>,
                  I built REST APIs with Java and Micronaut. For the first time, I could
                  follow a request from the screen into code I could read, run, and change.
                </p>
                <p>
                  Around the same time, I co-founded <strong data-focus="1">Autovity Tech</strong>.
                  Nobody hands a founder a ticket. Before I could design a system, I had
                  to figure out which problem was worth solving.
                </p>
              </div>
            </section>

            <section className="story-section" aria-labelledby="ownership">
              <h2 id="ownership">Beyond the ticket.</h2>
              <div className="story-section__body">
                <p>
                  At <strong data-focus="0">Waterflow Technology</strong>, I built
                  enterprise applications with ASP.NET Core, React, Next.js, and SQL.
                </p>
                <p>
                  Then I started talking to stakeholders, helping shape the architecture,
                  testing releases, and maintaining what we shipped. Each of those used
                  to look like someone else’s job.
                </p>
                <p className="story-section__closing">
                  Maintaining a feature changed the questions I asked before building
                  the next one. How will we test it? What happens when the rules change?
                </p>
              </div>
            </section>

            <section className="story-section" aria-labelledby="production">
              <h2 id="production">When things slow down.</h2>
              <div className="story-section__body">
                <p>
                  How do you investigate a slowdown you can’t reproduce locally?
                </p>
                <p>
                  At <strong data-focus="0">ITsutra</strong>, some problems only
                  surfaced under production load. As a Product Engineer working with
                  .NET, Azure, and Dynamics 365, I introduced centralized logging and
                  monitoring so the team could see what was happening across services.
                </p>
                <p>
                  That experience followed me into code reviews and mentoring.
                  One question I like to ask is how we’ll know if a change is working
                  once it ships.
                </p>
              </div>
            </section>

            <section className="story-section" aria-labelledby="now">
              <h2 id="now">What I’m building.</h2>
              <div className="story-section__body">
                <p>
                  Today I’m a Full Stack Developer at <strong data-focus="0">Tekkon Nepal</strong>,
                  working with Plancare Australia on software for aged care providers
                  and teams delivering services under the National Disability Insurance Scheme (NDIS).
                </p>
                <p>
                  I work on CarePlan and have also contributed to Plancare’s mobile apps.
                  On the web, my work spans React and Angular interfaces, C# APIs built with
                  ASP.NET Core, and SQL Server.
                </p>
                <p>
                  I fix bugs and improve the user interface. On the backend, I built
                  a local index for Australian Business Number (ABN) lookups and
                  reduced round trips to SQL Server.
                </p>
                <h3 className="background-work">Background jobs in .NET</h3>
                <p>
                  I use <code>BackgroundService</code> to automate scheduled work.
                  My jobs generate recurring appointments, calculate budget forecasts,
                  and process invoices and claims.
                </p>
                <p>
                  I’ve also worked on email and notification delivery, ABN data
                  synchronisation and indexing, document processing, and storage cleanup.
                </p>
                <p className="story-section__closing">
                  When a job fails, I want to know which run failed and what happened
                  before the retry. I’ve worked on retry logic and failure handling.
                  At CareTaskr, I preserved log correlation across jobs and added job
                  IDs to failure logs so developers could trace individual runs.
                </p>
              </div>
            </section>
          </div>
          <StoryStage />
          <footer className="story-footer" id="contact">
            <Horizon />
            <div className="story-footer__invitation">
              <h2>Still curious.</h2>
              <p>
                I’d love to hear about a tricky production issue, an architecture
                decision you’re weighing, or something you’re building.
              </p>
              <a className="contact-link" href={`mailto:${siteConfig.email}`}>
                Let’s talk <span aria-hidden="true">↗</span>
              </a>
              <CopyEmail />
            </div>
            <address
              className="story-footer__links"
              aria-label="Social links"
            >
              <a
                className="text-link"
                href={siteConfig.links.linkedin}
                rel="me noreferrer"
              >
                LinkedIn <span aria-hidden="true">↗</span>
              </a>
              <a
                className="text-link"
                href={siteConfig.links.github}
                rel="me noreferrer"
              >
                GitHub <span aria-hidden="true">↗</span>
              </a>
            </address>
          </footer>
        </div>

        <div className="colophon">
          <span>Designed and built by Piyushraj in Kathmandu, Nepal.</span>
          <a className="text-link" href="#top">Back to top <span aria-hidden="true">↑</span></a>
        </div>
      </article>
    </main>
  );
}
