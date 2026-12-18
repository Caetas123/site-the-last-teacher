import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, lang, project, tr } from "@/lib/i18n";
import { SiteHeader, SiteFooter } from "@/components/site-shell";
import "../globals.css";

type Props = { params: Promise<{ locale: string }> };
export function generateStaticParams() {
  return [{ locale: "pt-br" }, { locale: "en" }];
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const description = tr(
    locale,
    "The Last Teacher é um jogo de luta em pixel art para Windows.",
    "The Last Teacher is a pixel-art fighting game for Windows.",
  );
  return {
    title: { default: "The Last Teacher", template: "%s | The Last Teacher" },
    description,
    metadataBase: new URL(project.url),
    icons: { icon: "/media/icon.ico" },
    openGraph: { title: "The Last Teacher", description, images: ["/media/trailer-poster.png"] },
  };
}
export default async function LocaleLayout({
  params,
  children,
}: Props & { children: React.ReactNode }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={lang(locale)}>
      <body>
        <a className="skip" href="#content">
          {tr(locale, "Ir ao conteúdo", "Skip to content")}
        </a>
        <SiteHeader locale={locale} />
        <main id="content">{children}</main>
        <SiteFooter locale={locale} />
      </body>
    </html>
  );
}
