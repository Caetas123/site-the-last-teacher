import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, lang, tr } from "@/lib/i18n";
import { getPatches, getSitePatches } from "@/server/releases";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ product?: string }> };
export default async function PatchNotes({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const choice = (await searchParams).product;
  const product = choice === "launcher" || choice === "site" ? choice : "game";
  const notes = await (product === "site" ? getSitePatches() : getPatches(product));
  const t = (pt: string, en: string) => tr(locale, pt, en);
  const tabs = [
    ["game", t("Jogo", "Game")],
    ["launcher", "Launcher"],
    ["site", t("Site", "Website")],
  ];
  return (
    <div className="wrap inner">
      <Link className="back-link" href={`/${locale}`}>
        <span aria-hidden="true">←</span> {t("Voltar ao início", "Back to home")}
      </Link>
      <h1>{t("Notas de atualização", "Patch notes")}</h1>
      <nav className="tabs" aria-label={t("Produto", "Product")}>
        {tabs.map(([key, label]) => (
          <Link
            key={key}
            className="button"
            aria-current={key === product ? "page" : undefined}
            href={`/${locale}/changelog?product=${key}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {notes.length ? (
        <div className="patches">
          {notes.map((note) => {
            const items = locale === "pt-br" ? note.pt : note.en;
            return (
              <article className="panel" key={note.version}>
                <h2>
                  {t("Versão", "Version")} {note.version}
                </h2>
                {note.date && (
                  <time dateTime={note.date}>
                    {new Intl.DateTimeFormat(lang(locale), {
                      dateStyle: "medium",
                      timeZone: "UTC",
                    }).format(new Date(note.date))}
                  </time>
                )}
                {items.length ? (
                  <ul>
                    {items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p>
                    {t(
                      "Confira as notas desta versão no GitHub.",
                      "See the notes for this version on GitHub.",
                    )}
                  </p>
                )}
                {note.url && (
                  <a href={note.url} target="_blank" rel="noopener noreferrer">
                    {t("Ver no GitHub", "View on GitHub")} <span aria-hidden="true">↗</span>
                  </a>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p>{t("Ainda não há notas para exibir.", "There are no patch notes to show yet.")}</p>
      )}
    </div>
  );
}
