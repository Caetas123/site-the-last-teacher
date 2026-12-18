"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { type Locale } from "@/lib/i18n";

export function LanguageLink({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const query = new URLSearchParams(useSearchParams());
  query.set("language", "1");
  const next = locale === "pt-br" ? "en" : "pt-br";
  const href = pathname.replace(/^[/](en|pt-br)(?=\/|$)/, "/" + next) + "?" + query.toString();
  return (
    <a
      className="lang-link"
      href={href}
      onClick={({ currentTarget }) => {
        const target = new URL(currentTarget.href);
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
