import Link from "next/link";
import { siteConfig } from "./site-config";
import { ThemeToggle } from "./theme-toggle";
import { StoryStage } from "./story-stage";
import { Horizon } from "./horizon";
import { ChapterSnap } from "./chapter-snap";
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
      <ChapterSnap />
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
              <h1>My Story<span className="title-period">.</span></h1>
              <div className="story-header__intro">
                <p className="story-header__lead">
                  Curiosity brought me to software. Ownership keeps me here.
                </p>
                <p>
                  I’ve always wanted to understand what happens behind the screen.
                  That curiosity took me from writing my first APIs to owning
                  systems people depend on.
                </p>
              </div>
              <a className="scroll-cue" href="#chapter-beginning">
                <span>Begin the story</span>
                <span className="scroll-cue__line" aria-hidden="true" />
              </a>
            </header>

            <section className="story-section" id="chapter-beginning" aria-labelledby="beginning">
              <h2 id="beginning">Beginning</h2>
              <div className="story-section__body">
                <p>
                  At <strong data-focus="0">Citytech Global</strong>, I built REST APIs
                  with Java and Micronaut as a backend intern. For the first time, I could
                  follow a request from the screen into code I could read, run, and
                  change.
                </p>
                <p>
                  Around the same time, I co-founded <strong data-focus="1">Autovity
                  Tech</strong>. Nobody hands a founder a ticket. Before I could design a
                  system, I had to figure out which problem was worth solving for the
                  business.
                </p>
                <p className="story-section__closing">
                  I was learning how to build software and how to decide what to build at
                  the same time.
                </p>
              </div>
            </section>

            <section className="story-section" aria-labelledby="ownership">
              <h2 id="ownership">Ownership</h2>
              <div className="story-section__body">
                <p>
                  At <strong data-focus="0">Waterflow Technology</strong>, I started out
                  building features for enterprise applications with ASP.NET Core, React,
                  Next.js, and SQL.
                </p>
                <p>
                  Then I started talking to stakeholders about requirements, helping shape
                  the architecture, testing releases, and maintaining what we shipped.
                  Each of those used to look like someone else’s job.
                </p>
                <p>
                  Once I was on both sides of a release, I could see how a decision made
                  in a planning meeting might make a feature hard to test or change months
                  later.
                </p>
                <p className="story-section__closing">
                  What I learned maintaining one feature shaped the questions I asked
                  before building the next.
                </p>
              </div>
            </section>

            <section className="story-section" aria-labelledby="production">
              <h2 id="production">Production</h2>
              <div className="story-section__body">
                <p>
                  As a Product Engineer at <strong data-focus="0">ITsutra</strong>, I
                  worked on enterprise software built with .NET, Azure, and Dynamics 365.
                  Some of the hardest problems only appeared under production load.
                </p>
                <p>
                  How do you investigate a slowdown you can’t reproduce locally? I
                  introduced centralized logging and monitoring so we could see what was
                  happening across services. I also tuned database queries and added
                  caching to speed up requests.
                </p>
                <p>
                  I mentored junior developers and reviewed their code. That gave me a
                  chance to bring what I’d learned in production back to the team.
                </p>
                <p className="story-section__closing">
                  One question I like to ask about a change is how we’ll know if it’s
                  working once it ships.
                </p>
              </div>
            </section>

            <section className="story-section" aria-labelledby="now">
              <h2 id="now">Now</h2>
              <div className="story-section__body">
                <p>
                  Today, I’m a Full Stack Developer at <strong data-focus="0">Tekkon
                  Nepal</strong>. I work with Plancare Australia on software for managing
                  healthcare services.
                </p>
                <p>
                  Part of my job is talking with stakeholders about how their teams work.
                  I translate those conversations into workflows, APIs, and background
                  jobs using C#, ASP.NET Core, React, Angular, and SQL Server.
                </p>
                <p>
                  The problems I enjoy most rarely end with “write another endpoint.” When
                  a screen is slow, I want to follow the request all the way down to the
                  database. Which query is doing too much work? What changes when more
                  people use the system at once?
                </p>
                <p className="story-section__closing">
                  That’s still what draws me behind the screen. I want to understand the
                  problem from the first conversation and stay with it long enough to see
                  how the solution holds up.
                </p>
              </div>
            </section>
          </div>
          <StoryStage />
          <footer className="story-footer">
            <Horizon />
            <div className="story-footer__invitation">
              <h2>Still curious.</h2>
              <p>
                If you’re working on something worth thinking through, I’d love
                to hear about it.
              </p>
              <a className="contact-link" href={`mailto:${siteConfig.email}`}>
                Let’s talk <span aria-hidden="true">↗</span>
              </a>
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
          <a className="text-link" href="#top">Back to top <span aria-hidden="true">↑</span></a>
        </div>
      </article>
    </main>
  );
}
