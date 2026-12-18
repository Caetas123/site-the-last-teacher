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
      onClick={({ currentTarget }) => {
        const target = new URL(currentTarget.href);
        const query = new URLSearchParams(window.location.search);
        query.set("language", "1");
        target.search = query.toString();
        target.hash = window.location.hash;
        currentTarget.href = target.href;
      }}
      hrefLang={next}
      lang={next}
      aria-label={next === "en" ? "Read in English" : "Ler em português"}
    >
      {next === "en" ? "EN" : "PT-BR"}
    </a>
  );
}
