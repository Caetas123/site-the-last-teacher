import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, project, tr } from "@/lib/i18n";

const fighters = [
  { name: "Diego", image: "diego", pt: "História e Filosofia", en: "History and Philosophy" },
  {
    name: "Jamanta",
    image: "jamanta",
    pt: "TI, programação e design",
    en: "IT, programming and design",
  },
  { name: "Renata", image: "renata", pt: "Artes", en: "Art" },
  { name: "Carriero", image: "carriero", pt: "Química", en: "Chemistry" },
];
export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = (pt: string, en: string) => tr(locale, pt, en);
  return (
    <>
      <section className="hero">
        <div className="wrap hero-layout">
          <div className="hero-copy">
            <p className="tag">{t("Jogo de luta em pixel art", "Pixel-art fighting game")}</p>
            <h1 className="sr">The Last Teacher</h1>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="hero-logo"
              src="/media/logo.png"
              width={406}
              height={173}
              alt=""
              fetchPriority="high"
            />
            <p className="lead">
              {t(
                "Quatro professores. Quatro arenas. Quando o sinal toca, a escola vira campo de batalha.",
                "Four teachers. Four arenas. When the bell rings, the school becomes a battleground.",
              )}
            </p>
            <div className="hero-actions">
              <a className="button primary" href={project.download}>
                {t("Baixar launcher", "Download launcher")}
              </a>
              <a className="button quiet" href="#trailer">
                {t("Ver trailer", "Watch trailer")}
              </a>
            </div>
            <small className="system-note">Windows 64-bit</small>
          </div>
          <div className="hero-visual" aria-hidden="true" />
        </div>
      </section>
      <section id="game" className="wrap section">
        <div className="section-intro">
          <h2>{t("Escolha seu lutador", "Choose your fighter")}</h2>
          <p>
            {t(
              "Jogue contra outra pessoa no mesmo computador, lute contra a CPU ou assista a um combate entre dois bots.",
              "Play a friend on the same computer, face the CPU or watch two bots fight.",
            )}
          </p>
        </div>
        <div className="fighter-grid">
          {fighters.map((fighter) => (
            <article className="fighter" key={fighter.name}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/media/${fighter.image}-idle.gif`}
                width={130}
                height={130}
                alt=""
                loading="lazy"
              />
              <h3>{fighter.name}</h3>
              <p>{t(fighter.pt, fighter.en)}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="trailer" className="wrap section trailer">
        <h2>{t("Trailer", "Trailer")}</h2>
        <video
          controls
          playsInline
          preload="none"
          poster="/media/trailer-poster.png"
          aria-label={t("Trailer do The Last Teacher", "The Last Teacher trailer")}
        >
          <source src="/media/trailer.mp4" type="video/mp4" />
          {t(
            "Seu navegador não consegue reproduzir o trailer.",
            "Your browser cannot play the trailer.",
          )}
        </video>
      </section>
      <section className="wrap section link-cards">
        <div className="panel">
          <h2>{t("Notas de atualização", "Patch notes")}</h2>
          <p>
            {t(
              "Acompanhe as versões do jogo, do launcher e do site.",
              "Follow releases for the game, launcher and website.",
            )}
          </p>
          <Link href={`/${locale}/changelog`}>{t("Ver histórico", "View patch notes")} →</Link>
        </div>
        <div className="panel">
          <h2>{t("Fale com a equipe", "Contact the team")}</h2>
          <p>
            {t(
              "Encontrou um problema ou tem uma ideia para o jogo?",
              "Found an issue or have an idea for the game?",
            )}
          </p>
          <Link href={`/${locale}/support`}>{t("Enviar relato", "Send a report")} →</Link>
        </div>
      </section>
    </>
  );
}
