import Link from "next/link";
import { CoinCard } from "@/components/coin-card";
import { Copy } from "@/components/copy";
import { MadeBy } from "@/components/footer";
import { FundForm } from "@/components/fund-form";
import { Intro } from "@/components/intro/intro";
import { TOKEN_CA } from "@/lib/env";
import { ProviderLogo } from "@/components/logo";
import { listedTokens, marketTokens } from "@/lib/markets";
import { ACTIVE_PROVIDERS } from "@/lib/providers";

export const dynamic = "force-dynamic";

const MARQUEE = "LAUNCH A COIN ✦ EVERY TRADE = FEES ✦ FEES FUND THE GAME ✦ DEVS CLAIM ✦ ANY GAME ✦ GO VIRAL ✦ ";

const STEPS = [
  {
    title: "LAUNCH A COIN",
    body: "Pick any Steam game, Steam player or Roblox creator. It goes live on pump.fun.",
    icon: "M7 1h2v1h1v2h1v5h1v1h1v3h-2v-1h-1v1H5v-1H4v1H2v-3h1V9h1V4h1V2h1V1h1zm0 4v2h2V5z",
  },
  {
    title: "EVERY TRADE = FEES",
    body: "pump.fun pays creator fees on every buy and sell, before and after graduation.",
    icon: "M3 4h10v1h1v1h1v5h-1v1h-2v-1h-1v-1H5v1H4v1H2v-1H1V6h1V5h1zm1 2v1H3v1h1v1h1V8h1V7H5V6zm7 0v1h1V6zm-1 2v1h1V8zm2 0v1h1V8z",
  },
  {
    title: "FEES FUND THE GAME",
    body: "They land in a wallet made only for that game or dev. Nobody else can touch them.",
    icon: "M5 2h6v1h1v1h1v1h1v6h-1v1h-1v1h-1v1H5v-1H4v-1H3v-1H2V5h1V4h1V3h1zm2 3v1H6v1h1v1h2v1H6v1h1v1h2v-1h1V9H9V8H7V7h3V6H9V5z",
  },
  {
    title: "THE DEV CLAIMS",
    body: "They sign in with the platform's official login to prove it's them, then claim to any wallet.",
    icon: "M3 2h10v2h2v3h-1v1h-2v1h-1v1H9v2h2v1h1v2H4v-2h1v-1h2v-2H5V9H4V8H2V7H1V4h2zm-1 3v1h1V5zm11 0v1h1V5z",
  },
];

export default async function Home() {
  const tokens = await marketTokens(listedTokens().slice(0, 8)).catch(() => []);
  return (
    <>
      <div id="boot" className="boot" role="status" aria-label="Loading" suppressHydrationWarning>
        <img src="/assets/img/dice.png" alt="" className="boot__dice" />
        <div className="boot__title">ARCADES</div>
        <div className="boot__bar"><span id="bootFill" suppressHydrationWarning /></div>
        <div className="boot__pct"><span id="bootPct" suppressHydrationWarning>000</span>%</div>
        <button className="boot__start" id="bootStart" type="button">PRESS START</button>
        <p className="boot__hint">click / any key</p>
      </div>

      <section className="intro" id="intro">
        <div className="intro__sticky">
          <canvas id="pspCanvas" suppressHydrationWarning />
          <div className="intro__type" aria-hidden>
            <span className="intro__big intro__big--l">ARC</span>
            <span className="intro__big intro__big--r">ADES</span>
          </div>
          <h1 className="sr-only">ARCADES — the game launchpad on pump.fun</h1>
          <div className="rail" id="rail" aria-live="polite">
            <b id="railIdx" suppressHydrationWarning>01</b><i>/08</i>
            <span className="rail__name" id="railName" suppressHydrationWarning>INSERT COIN</span>
          </div>
          <div className="keys" aria-hidden>
            <kbd data-key="prev">←</kbd><kbd data-key="next">→</kbd><kbd data-key="x">✕</kbd>
            <span>drag to tilt</span>
          </div>
          <a className="cue" href="#about" aria-label="Scroll down"><i /><span>scroll</span></a>
        </div>
      </section>

      <section className="sec about" id="about">
        <div className="wrap">
          <p className="eyebrow" data-reveal>// player 1 has entered</p>
          <h2 className="huge" data-reveal data-glitch="THE GAME LAUNCHPAD">THE GAME LAUNCHPAD</h2>
          <div className="about__grid">
            <img src="/assets/img/dice.png" alt="" className="about__dice" data-reveal aria-hidden />
            <div className="about__copy" data-reveal>
              <p>ARCADES is where games get funded by the people who play them, on pump.fun.</p>
              <p>
                Launch a coin for any Steam game, Steam player or Roblox creator. Every trade pays creator fees into a
                wallet only the real dev can claim, and buys Steam or Roblox gift cards for holders. No permission needed
                to launch, and no way for anyone else to take the fees.
              </p>
              <p className="dim">&gt; build games. earn from every trade._</p>
              <div className="row">
                <Link href="/launch" className="btn btn--lg">Launch a coin</Link>
                <Link href="/claim" className="btn btn--lg btn--ghost">I'm a dev, claim fees</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="marquee" aria-hidden>
        <div className="marquee__track">
          {[0, 1].map((round) => (
            <span key={round}>
              {ACTIVE_PROVIDERS.map((item) => (
                <span className="marquee__item" key={item.id}>
                  <ProviderLogo id={item.id} size={28} /> {item.label.toUpperCase()} ✦
                </span>
              ))}
              {MARQUEE}
            </span>
          ))}
        </div>
      </div>

      <section className="sec" id="live">
        <div className="wrap">
          <div className="sec__head">
            <div>
              <p className="eyebrow" data-reveal>// now playing</p>
              <h2 className="huge" data-reveal data-glitch="JUST LAUNCHED">JUST LAUNCHED</h2>
            </div>
            <Link href="/markets" className="link silk">All markets →</Link>
          </div>
          {tokens.length ? (
            <div className="grid">
              {tokens.map((token) => (
                <CoinCard key={token.mint} token={token} />
              ))}
            </div>
          ) : (
            <div className="empty" data-reveal>
              <p className="px" style={{ fontSize: ".7rem" }}>NO COINS YET</p>
              <p>Be first. Pick a game and launch.</p>
              <Link href="/launch" className="btn">Launch a coin</Link>
            </div>
          )}
        </div>
      </section>

      <section className="sec" id="how">
        <div className="wrap">
          <p className="eyebrow" data-reveal>// how to play</p>
          <h2 className="huge" data-reveal data-glitch="4 STEPS">4 STEPS</h2>
          <ol className="cards">
            {STEPS.map((step, index) => (
              <li className="card" data-reveal key={step.title}>
                <span className="card__n">STEP {index + 1} OF 4</span>
                <svg className="card__ico" viewBox="0 0 16 16" aria-hidden><path d={step.icon} /></svg>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="sec" id="players">
        <div className="wrap">
          <p className="eyebrow" data-reveal>// select player</p>
          <h2 className="huge" data-reveal data-glitch="WHO GETS PAID">WHO GETS PAID</h2>
          <div className="players">
            {ACTIVE_PROVIDERS.map((item, index) => (
              <Link href="/launch" className="player" data-reveal key={item.id}>
                <span className="card__n">P{index + 1} · {item.kind.toUpperCase()}</span>
                <ProviderLogo id={item.id} size={40} className="player__logo" />
                <b>{item.label}</b>
                <span>{item.blurb}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="sec fund" id="fund">
        <div className="wrap">
          <p className="eyebrow" data-reveal>// level up</p>
          <h2 className="huge" data-reveal data-glitch="DEVELOPMENT FUND">DEVELOPMENT FUND</h2>
          <div className="fund__grid">
            <div className="fund__info" data-reveal>
              <p>
                Got a game idea? ARCADES backs indie devs. Apply below and we'll review your pitch.
                Selected projects get funded through coin launches where <strong>50% of all trading fees go directly to development</strong>.
              </p>
              <h3>How it works</h3>
              <ul>
                <li>Submit your game idea and background</li>
                <li>We review and reach out if it's a fit</li>
                <li>We launch a coin for your project</li>
                <li>Every trade funds your development</li>
                <li>Build your game, grow your community</li>
              </ul>
              <h3>What we look for</h3>
              <ul>
                <li>Creative and original game concepts</li>
                <li>Passionate devs who ship</li>
                <li>Ideas that can build a community</li>
                <li>Any stage: concept to playable demo</li>
              </ul>
            </div>
            <div data-reveal>
              <FundForm />
            </div>
          </div>
        </div>
      </section>

      <section className="sec end" id="start">
        <div className="wrap end__wrap">
          <img src="/assets/img/dice.png" alt="" className="end__dice" aria-hidden />
          <h2 className="end__title" data-reveal>ARCADES</h2>
          <p className="end__sub" data-reveal>INSERT COIN</p>
          <div className="row" data-reveal style={{ justifyContent: "center" }}>
            <Link href="/launch" className="btn btn--lg">Launch a coin</Link>
            <Link href="/claim" className="btn btn--lg btn--ghost">Claim fees</Link>
          </div>
          <div className="end__ca" data-reveal>
            {TOKEN_CA && <Copy value={TOKEN_CA} label="CA" full />}
            <MadeBy />
          </div>
          <p className="end__press">PRESS START</p>
        </div>
        <footer className="foot wrap">
          <span className="row" style={{ gap: "1rem" }}>
            <span>© ARCADES · BUILT ON PUMP.FUN</span>
            {TOKEN_CA && <Copy value={TOKEN_CA} label="CA" />}
          </span>
          <span className="row" style={{ gap: "1.2rem" }}>
            <Link href="/docs">DOCS</Link>
            <a href="https://sketchfab.com/3d-models/sony-psp-dca89d10ec304d0cab76837750df7761" target="_blank" rel="noreferrer">
              PSP MODEL: ILYA OSTROVSKY · CC BY 4.0
            </a>
            <a href="#intro">↑ TOP</a>
          </span>
        </footer>
      </section>

      <Intro />
    </>
  );
}
