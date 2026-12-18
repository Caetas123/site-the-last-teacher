import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, tr } from "@/lib/i18n";

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = (pt: string, en: string) => tr(locale, pt, en);
  return (
    <article className="wrap inner privacy-page">
      <Link href={`/${locale}/support`} className="back-link">
        <span aria-hidden="true">←</span> {t("Voltar ao suporte", "Back to support")}
      </Link>
      <h1>{t("Privacidade no suporte", "Support privacy")}</h1>
      <div className="panel privacy-copy">
        <h2>{t("Quais dados chegam à equipe?", "What does the team receive?")}</h2>
        <p>
          {t(
            "O relato e os anexos que você decidir enviar. O contato é opcional e serve para a equipe tirar dúvidas ou responder. Relatos pelo jogo ou launcher enviam o código de erro e as versões disponíveis quando você autoriza o envio.",
            "The report and attachments you choose to send. Contact details are optional and let the team ask questions or reply. Reports from the game or launcher send the error code and available versions when you approve sending.",
          )}
        </p>
        <h2>{t("Como os dados são usados?", "How is the information used?")}</h2>
        <p>
          {t(
            "A equipe usa o relato para entender, reproduzir e corrigir problemas ou avaliar sugestões. O conteúdo fica protegido no painel e os anexos são privados. O site usa um identificador derivado do endereço IP para limitar abusos e um cookie para guardar a preferência de idioma.",
            "The team uses reports to understand, reproduce and fix issues or review suggestions. Report data is protected in the team dashboard and attachments are private. The site uses an identifier derived from the IP address to limit abuse and a cookie to store your language preference.",
          )}
        </p>
        <h2>{t("Por quanto tempo ficam guardados?", "How long do we keep it?")}</h2>
        <p>
          {t(
            "Relatos são removidos em até 180 dias após o envio ou 90 dias após a resolução ou encerramento, o que ocorrer primeiro. Anexos pendentes são limpos após um dia. Para solicitar acesso, correção ou exclusão antes disso, procure a equipe pelo formulário e informe o protocolo.",
            "Reports are removed after 180 days from submission or 90 days from resolution or closure, whichever comes first. Pending attachments are cleared after one day. To request access, correction or deletion sooner, contact the team using the form and include the reference.",
          )}
        </p>
      </div>
    </article>
  );
}
