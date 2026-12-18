import Link from "next/link";
import { Suspense } from "react";
import { project, tr, type Locale } from "@/lib/i18n";
import { LanguageLink } from "./language-link";

export function SiteHeader({ locale }: { locale: Locale }) {
  return (
    <header className="site-header">
      <div className="wrap nav">
        <Link className="brand" href={`/${locale}`} aria-label="The Last Teacher">
          {/* The game logo is pre-rendered pixel art. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/logo.png" width={109} height={50} alt="" />
        </Link>
        <nav aria-label={tr(locale, "Navegação principal", "Main navigation")}>
          <Link href={`/${locale}#game`}>{tr(locale, "O jogo", "The game")}</Link>
          <Link href={`/${locale}/changelog`}>{tr(locale, "Atualizações", "Patch notes")}</Link>
          <Link href={`/${locale}/support`}>{tr(locale, "Suporte", "Support")}</Link>
        </nav>
        <Suspense>
          <LanguageLink locale={locale} />
        </Suspense>
      </div>
    </header>
  );
}
export function SiteFooter({ locale }: { locale: Locale }) {
  return (
    <footer className="site-footer">
      <div className="wrap footer-content">
        <span>The Last Teacher</span>
        <nav aria-label={tr(locale, "Links do projeto", "Project links")}>
          <a href={project.game} target="_blank" rel="noopener noreferrer">
            {tr(locale, "Jogo no GitHub", "Game on GitHub")} <span aria-hidden="true">↗</span>
          </a>
          <a href={project.launcher} target="_blank" rel="noopener noreferrer">
            Launcher {tr(locale, "no GitHub", "on GitHub")} <span aria-hidden="true">↗</span>
          </a>
          <Link href={`/${locale}/privacy`}>{tr(locale, "Privacidade", "Privacy")}</Link>
          <Link href={`/${locale}/admin`}>{tr(locale, "Área da equipe", "Team access")}</Link>
        </nav>
      </div>
    </footer>
  );
}
