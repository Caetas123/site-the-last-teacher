import { notFound } from "next/navigation";
import { isLocale, tr } from "@/lib/i18n";
import { ReportForm } from "@/features/support/report-form";
import { supportAvailable } from "@/server/infrastructure";

export const dynamic = "force-dynamic";
export default async function SupportPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = (pt: string, en: string) => tr(locale, pt, en);
  return (
    <div className="wrap inner">
      <h1>{t("Suporte", "Support")}</h1>
      <p>
        {t(
          "Conte à equipe o que aconteceu ou o que você gostaria de ver numa próxima versão.",
          "Tell the team what happened or what you would like to see in a future version.",
        )}
      </p>
      <div className="form-layout">
        <ReportForm locale={locale} available={supportAvailable()} />
        <aside className="aside panel">
          <h2>{t("Ao relatar um bug", "When reporting a bug")}</h2>
          <ul>
            <li>
              {t("Diga em qual tela ou arena ocorreu.", "Say which screen or arena you were on.")}
            </li>
            <li>
              {t("Conte o que fez antes do problema.", "Describe what you did before the issue.")}
            </li>
            <li>
              {t(
                "Anexe uma imagem ou um vídeo se ajudar a explicar.",
                "Attach an image or video if it helps explain.",
              )}
            </li>
          </ul>
          <p>
            {t(
              "Antes de enviar prints ou vídeos, confira se não mostram senhas ou informações pessoais.",
              "Before sending screenshots or videos, check them for passwords or personal information.",
            )}
          </p>
        </aside>
      </div>
    </div>
  );
}
