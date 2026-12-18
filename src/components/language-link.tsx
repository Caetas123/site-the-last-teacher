"use client";

import { usePathname } from "next/navigation";
import { type Locale } from "@/lib/i18n";

export function LanguageLink({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const next = locale === "pt-br" ? "en" : "pt-br";
  const href = pathname.replace(/^[/](en|pt-br)(?=\/|$)/, "/" + next) + "?language=1";
  return (
    <a
      className="lang-link"
      href={href}
      hrefLang={next}
      lang={next}
      aria-label={next === "en" ? "Read in English" : "Ler em português"}
    >
      {next === "en" ? "EN" : "PT-BR"}
    </a>
  );
}
