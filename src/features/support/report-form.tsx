"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { limits, Mime, reportSchema } from "@/lib/contracts";
import { tr, type Locale } from "@/lib/i18n";
import { ClientError, jsonRequest } from "./client";

type Receipt = {
  id: string;
  proof: string | null;
  uploads: { id: string; url: string; type: string }[];
  warning?: string;
};
export function ReportForm({ locale, available }: { locale: Locale; available: boolean }) {
  const [kind, setKind] = useState("bug");
  const [contact, setContact] = useState("");
  const [fileList, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<string>();
  const [warning, setWarning] = useState(false);
  const t = (pt: string, en: string) => tr(locale, pt, en);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || receipt || !available) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const result = reportSchema.safeParse({
      kind,
      locale,
      component: values.component,
      title: values.title,
      description: values.description,
      version: values.version,
      steps: values.steps,
      expected: values.expected,
      consent: values.consent === "on",
      website: values.website,
      ...(contact ? { contact: { via: contact, value: values.contactValue } } : {}),
      files: fileList.map((file) => ({ type: file.type, size: file.size })),
    });
    setError("");
    if (!result.success) {
      setError(
        result.error.issues.some((issue) => issue.path[0] === "files")
          ? t(
              "Confira o formato, a quantidade e o tamanho dos anexos.",
              "Check the file types, count and sizes.",
            )
          : t(
              "Confira o título, a descrição, a versão e o contato informado.",
              "Check the title, description, version and contact details.",
            ),
      );
      return;
    }
    setBusy(true);
    try {
      const saved = await jsonRequest<Receipt>("/api/support/reports", "POST", result.data);
      let incomplete = Boolean(saved.warning);
      if (saved.proof && saved.uploads.length) {
        setUploading(true);
        try {
          const uploads = await Promise.allSettled(
            saved.uploads.map(async (upload, index) => {
              const response = await fetch(upload.url, {
                method: "PUT",
                headers: { "Content-Type": upload.type, "x-upsert": "false" },
                credentials: "omit",
                body: fileList[index],
                signal: AbortSignal.timeout(150000),
              });
              if (!response.ok) throw new Error("upload");
            }),
          );
          const completion = await jsonRequest<{ pending: number }>(
            `/api/support/reports/${saved.id}/complete`,
            "POST",
            { proof: saved.proof },
          );
          incomplete =
            completion.pending > 0 || uploads.some((upload) => upload.status === "rejected");
        } catch {
          incomplete = true;
        }
      }
      setWarning(incomplete);
      setReceipt(saved.id);
    } catch (cause) {
      setError(
        cause instanceof ClientError && cause.message === "rate"
          ? t(
              "Muitos envios recentes. Tente novamente em alguns minutos.",
              "Too many recent reports. Try again in a few minutes.",
            )
          : t(
              "Não deu para enviar o relato. Tente novamente mais tarde.",
              "We could not send the report. Try again later.",
            ),
      );
    } finally {
      setUploading(false);
      setBusy(false);
    }
  }
  if (receipt)
    return (
      <div className="panel" role="status">
        <h2>{t("Relato enviado", "Report sent")}</h2>
        <p>
          {t(
            "Guarde o protocolo se precisar falar sobre este relato.",
            "Keep the reference if you need to follow up about this report.",
          )}
        </p>
        <code className="receipt">{receipt}</code>
        {warning && (
          <p className="notice error">
            {t(
              "Seu texto chegou à equipe. Um ou mais anexos ficaram pendentes. Você pode enviar outro relato com o protocolo e os anexos.",
              "The team received your text. One or more files could not be attached. You can send another report with this reference and the missing files.",
            )}
          </p>
        )}
      </div>
    );
  return (
    <form
      className="panel form-grid report-form"
      onSubmit={submit}
      onInvalid={(event) => {
        if (event.target instanceof HTMLElement) {
          const details = event.target.closest("details");
          if (details) details.open = true;
        }
      }}
    >
      {!available && (
        <p className="notice error" role="status">
          {t(
            "O envio de relatos está indisponível no momento.",
            "Report submission is currently unavailable.",
          )}
        </p>
      )}
      <div className="two-col">
        <label>
          {t("Tipo de relato", "Report type")}
          <select name="kind" value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="bug">{t("Problema", "Bug")}</option>
            <option value="suggestion">{t("Sugestão", "Suggestion")}</option>
          </select>
        </label>
        <label>
          {t("Produto", "Product")}
          <select name="component">
            <option value="game">{t("Jogo", "Game")}</option>
            <option value="launcher">Launcher</option>
            <option value="site">{t("Site", "Website")}</option>
          </select>
        </label>
      </div>
      <label>
        {t("Título do relato", "Report title")}
        <input name="title" required minLength={4} maxLength={110} />
      </label>
      <label>
        {kind === "bug"
          ? t("O que aconteceu?", "What happened?")
          : t("Qual é a sua sugestão?", "What do you suggest?")}
        <textarea name="description" required minLength={10} maxLength={4000} rows={5} />
      </label>
      {kind === "bug" && (
        <details className="report-extra">
          <summary>{t("Detalhes do problema (opcional)", "Issue details (optional)")}</summary>
          <div className="form-grid">
            <label>
              {t("Passos para repetir", "Steps to reproduce")}
              <textarea
                name="steps"
                maxLength={1600}
                rows={3}
                placeholder={t(
                  "Exemplo: abra o jogo, escolha Diego e comece uma luta.",
                  "Example: open the game, choose Diego and start a match.",
                )}
              />
            </label>
            <div className="two-col">
              <label>
                {t("O que você esperava?", "What did you expect?")}
                <input name="expected" maxLength={650} />
              </label>
              <label>
                {t("Versão do produto", "Product version")}
                <input
                  name="version"
                  placeholder="1.0.0"
                  maxLength={27}
                  pattern="[0-9]{1,6}(\.[0-9]{1,6}){1,3}"
                />
              </label>
            </div>
          </div>
        </details>
      )}
      <label className="report-attachments">
        {t("Anexos (opcional)", "Attachments (optional)")}
        <input
          name="attachments"
          type="file"
          accept={Object.keys(Mime).join(",")}
          multiple
          onChange={(event) => setFiles(Array.from(event.currentTarget.files ?? []))}
        />
        <small>
          {t(
            "Até 2 imagens e 1 vídeo. PNG, JPEG, WebP, MP4 ou WebM. Máximo de 6 MB por imagem e ",
            "Up to 2 images and 1 video. PNG, JPEG, WebP, MP4 or WebM. Up to 6 MB per image and ",
          )}
          {limits.total / 1_000_000} MB {t("no total.", "total.")}
        </small>
      </label>
      <div className="two-col">
        <label>
          {t("Contato de preferência (opcional)", "Preferred contact (optional)")}
          <select
            name="contact"
            value={contact}
            onChange={(event) => setContact(event.target.value)}
          >
            <option value="">{t("Sem contato", "No contact")}</option>
            <option value="email">E-mail</option>
            <option value="discord">Discord</option>
            <option value="telegram">Telegram</option>
          </select>
        </label>
        {contact && (
          <label>
            {contact === "email" ? "E-mail" : t("Nome de usuário", "Username")}
            <input
              key={contact}
              name="contactValue"
              required
              type={contact === "email" ? "email" : "text"}
              maxLength={120}
              placeholder={contact === "email" ? "player@example.com" : "@player"}
            />
          </label>
        )}
      </div>
      <div className="trap" aria-hidden="true">
        <input aria-label="Website" tabIndex={-1} autoComplete="off" name="website" />
      </div>
      <label>
        <input name="consent" type="checkbox" required />
        <span>
          {t(
            "Autorizo o uso dos dados enviados para analisar este relato. Li a ",
            "I authorize the team to use the information I send to review this report. I read the ",
          )}
          <Link href={`/${locale}/privacy`}>{t("política de privacidade", "privacy policy")}</Link>.
        </span>
      </label>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" className="button primary" disabled={busy || !available}>
          {busy ? t("Enviando…", "Sending…") : t("Enviar relato", "Send report")}
        </button>
        {uploading && (
          <span role="status">
            {t("Enviando e verificando anexos…", "Uploading and verifying attachments…")}
          </span>
        )}
      </div>
    </form>
  );
}
