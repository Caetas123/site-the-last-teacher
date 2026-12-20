"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { tr, type Locale } from "@/lib/i18n";
import { contactNames } from "@/lib/contracts";
import { ClientError, jsonRequest } from "@/features/support/client";
import { allows, type TeamAccess } from "./permissions";
import { Collaborators } from "./collaborators";

type Report = {
  id: string;
  kind: string;
  component: string;
  status: string;
  locale: string;
  created_at: string;
  detail: Record<string, unknown>;
};
type FileEntry = {
  id: string;
  media_type: string;
  size_bytes: number;
  ready: boolean;
  rejected: boolean;
};
type Entry = { report: Report; files: FileEntry[] };
function contactDisplay(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !("via" in value) ||
    !("value" in value) ||
    typeof value.via !== "string" ||
    typeof value.value !== "string" ||
    !Object.hasOwn(contactNames, value.via)
  )
    return undefined;
  return contactNames[value.via as keyof typeof contactNames] + " · " + value.value;
}
export function Dashboard({ locale, available }: { locale: Locale; available: boolean }) {
  const [access, setAccess] = useState<TeamAccess | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(available);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const canRead = allows(access, "reports_read");
  const canTriage = allows(access, "reports_triage");
  const canDelete = allows(access, "reports_delete");
  const canPublish = allows(access, "patches_publish");
  const [list, setList] = useState<Report[]>([]);
  const [entry, setEntry] = useState<Entry>();
  const [status, setStatus] = useState("");
  const [component, setComponent] = useState("");
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const t = useCallback((pt: string, en: string) => tr(locale, pt, en), [locale]);
  const states = {
    new: t("Novo", "New"),
    in_progress: t("Em análise", "In progress"),
    resolved: t("Resolvido", "Resolved"),
    closed: t("Encerrado", "Closed"),
  };
  const products = { game: t("Jogo", "Game"), launcher: "Launcher", site: t("Site", "Website") };
  const handleError = useCallback(
    (reason: unknown) => {
      if (reason instanceof ClientError && reason.message === "unauthorized") {
        setAccess(null);
        setList([]);
        setEntry(undefined);
      }
      setError(
        reason instanceof ClientError && reason.message === "credentials"
          ? t("Credenciais inválidas.", "Invalid credentials.")
          : reason instanceof ClientError && reason.message === "rate"
            ? t(
                "Muitas solicitações. Aguarde e tente novamente.",
                "Too many requests. Wait and try again.",
              )
            : reason instanceof ClientError && reason.message === "version_exists"
              ? t("Esta versão já foi publicada.", "This version is already published.")
              : t("Não foi possível concluir a ação.", "The request could not be completed."),
      );
    },
    [t],
  );
  const refresh = useCallback(async () => {
    const query = new URLSearchParams({ status, component, offset: String(offset) });
    const data = await jsonRequest<{ rows: Report[]; more: boolean }>(
      "/api/admin/reports?" + query,
    );
    setList(data.rows);
    setMore(data.more);
  }, [status, component, offset]);
  useEffect(() => {
    if (!available) return;
    let mounted = true;
    void jsonRequest<TeamAccess>("/api/admin/me")
      .then((session) => {
        if (mounted) setAccess(session);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingAccess(false);
      });
    return () => {
      mounted = false;
    };
  }, [available]);
  useEffect(() => {
    if (!canRead) return;
    const id = setTimeout(() => {
      void refresh().catch(handleError);
    }, 0);
    return () => clearTimeout(id);
  }, [canRead, refresh, handleError]);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
    } catch (reason) {
      handleError(reason);
    } finally {
      setBusy(false);
    }
  }
  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setPasswordVisible(false);
    void run(async () => {
      await jsonRequest("/api/admin/login", "POST", body);
      setAccess(await jsonRequest<TeamAccess>("/api/admin/me"));
    });
  }
  function submitNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form);
    const lines = (field: string) =>
      String(data.get(field))
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    void run(async () => {
      const saved = await jsonRequest<{ version: string }>("/api/admin/patches", "POST", {
        version: data.get("version"),
        pt: lines("pt"),
        en: lines("en"),
      });
      form.reset();
      setMessage(t("Nota publicada", "Patch note published") + " " + saved.version);
    });
  }
  const feedback = (
    <>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
    </>
  );
  if (loadingAccess)
    return (
      <p className="team-entry" role="status">
        {t("Carregando área da equipe…", "Loading team access…")}
      </p>
    );
  if (!access)
    return (
      <form className="panel form-grid team-entry" onSubmit={signIn} noValidate>
        {!available && (
          <p className="notice error">
            {t("O painel está indisponível no momento.", "Team access is currently unavailable.")}
          </p>
        )}
        <label>
          E-mail
          <input type="email" name="email" autoComplete="username" required maxLength={160} />
        </label>
        <div className="password-field">
          <label htmlFor="admin-password">{t("Senha", "Password")}</label>
          <div className="password-input">
            <input
              id="admin-password"
              type={passwordVisible ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={128}
            />
            <button
              type="button"
              aria-controls="admin-password"
              aria-label={
                passwordVisible
                  ? t("Ocultar senha", "Hide password")
                  : t("Mostrar senha", "Show password")
              }
              onClick={() => setPasswordVisible(!passwordVisible)}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
                <circle cx="12" cy="12" r="2.5" />
                {passwordVisible && <path d="m3 3 18 18" />}
              </svg>
            </button>
          </div>
        </div>
        {feedback}
        <button className="button primary" disabled={busy || !available}>
          {t("Entrar", "Sign in")}
        </button>
      </form>
    );
  const stateLabel = (value: string) => states[value as keyof typeof states] ?? value;
  const componentLabel = (value: string) => products[value as keyof typeof products] ?? value;
  const fields = [
    ["description", t("Descrição", "Description")],
    ["version", t("Versão", "Version")],
    ["steps", t("Passos para repetir", "Steps to reproduce")],
    ["expected", t("Resultado esperado", "Expected result")],
    ["contact", t("Contato", "Contact")],
    ["diagnostic", t("Diagnóstico", "Diagnostic")],
  ];
  return (
    <div className="admin-layout">
      <div className="row">
        <button
          className="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await jsonRequest("/api/admin/logout", "POST");
              setAccess(null);
              setEntry(undefined);
              setList([]);
            })
          }
        >
          {t("Sair", "Sign out")}
        </button>
      </div>
      {feedback}
      {access.accessMode === "single_session" && (
        <p className="notice">
          {t(
            "Esta conta permite uma sessão. Sair ou atingir o limite de uma hora encerra o acesso.",
            "This account allows one session. Signing out or reaching the one-hour limit ends access.",
          )}
        </p>
      )}
      {canRead && (
        <section className="panel form-grid">
          <h2>{t("Relatos", "Reports")}</h2>
          <div className="two-col">
            <label>
              {t("Situação", "Status")}
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setOffset(0);
                }}
              >
                <option value="">{t("Todas", "All statuses")}</option>
                {Object.entries(states).map(([key, value]) => (
                  <option key={key} value={key}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Produto", "Product")}
              <select
                value={component}
                onChange={(event) => {
                  setComponent(event.target.value);
                  setOffset(0);
                }}
              >
                <option value="">{t("Todos", "All products")}</option>
                {Object.entries(products).map(([key, value]) => (
                  <option key={key} value={key}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="report-list">
            {list.length ? (
              list.map((report) => (
                <button
                  className="report-item"
                  key={report.id}
                  onClick={() =>
                    void run(async () => {
                      setEntry(await jsonRequest<Entry>("/api/admin/reports/" + report.id));
                    })
                  }
                >
                  <strong>{String(report.detail.title ?? report.id)}</strong>
                  <br />
                  <small>
                    {componentLabel(report.component)} · {stateLabel(report.status)}
                  </small>
                </button>
              ))
            ) : (
              <p>{t("Nenhum relato encontrado.", "No reports found.")}</p>
            )}
          </div>
          <div className="row">
            {offset > 0 && (
              <button className="button" onClick={() => setOffset(offset - 40)}>
                {t("Anterior", "Previous")}
              </button>
            )}
            {more && (
              <button className="button" onClick={() => setOffset(offset + 40)}>
                {t("Próxima", "Next")}
              </button>
            )}
          </div>
        </section>
      )}
      {canRead && entry && (
        <section
          className="panel report-detail"
          aria-label={t("Detalhes do relato", "Report details")}
        >
          <h2>{String(entry.report.detail.title ?? entry.report.id)}</h2>
          <p>
            <code>{entry.report.id}</code> · {componentLabel(entry.report.component)} ·{" "}
            {entry.report.locale} ·{" "}
            <time dateTime={entry.report.created_at}>
              {new Date(entry.report.created_at).toLocaleDateString(locale)}
            </time>
          </p>
          <dl>
            {fields.map(([key, label]) => {
              const raw = entry.report.detail[key];
              const value = key === "contact" ? (contactDisplay(raw) ?? raw) : raw;
              if (!value) return null;
              return (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    {typeof value === "object" ? (
                      <code>{JSON.stringify(value, null, 2)}</code>
                    ) : (
                      String(value)
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          {entry.files.length > 0 && (
            <ul>
              {entry.files.map((file) => (
                <li key={file.id}>
                  {file.ready ? (
                    <a href={"/api/admin/files/" + file.id}>
                      {t("Baixar anexo", "Download attachment")} · {file.media_type} ·{" "}
                      {(file.size_bytes / 1_000_000).toFixed(2)} MB
                    </a>
                  ) : file.rejected ? (
                    t("Anexo rejeitado", "Rejected attachment")
                  ) : (
                    t("Anexo pendente", "Pending attachment")
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="two-col">
            {canTriage && (
              <label>
                {t("Alterar situação", "Change status")}
                <select
                  disabled={busy}
                  value={entry.report.status}
                  onChange={(event) => {
                    const value = event.target.value;
                    void run(async () => {
                      await jsonRequest("/api/admin/reports/" + entry.report.id, "PATCH", {
                        status: value,
                      });
                      setEntry({ ...entry, report: { ...entry.report, status: value } });
                      await refresh();
                    });
                  }}
                >
                  {Object.entries(states).map(([key, value]) => (
                    <option value={key} key={key}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="row">
              <button className="button" onClick={() => setEntry(undefined)}>
                {t("Fechar detalhes", "Close details")}
              </button>
              {canDelete && (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        t(
                          "Excluir este relato e seus anexos definitivamente?",
                          "Permanently delete this report and its attachments?",
                        ),
                      )
                    )
                      return;
                    void run(async () => {
                      await jsonRequest("/api/admin/reports/" + entry.report.id, "DELETE");
                      setEntry(undefined);
                      await refresh();
                    });
                  }}
                >
                  {t("Excluir", "Delete")}
                </button>
              )}
            </div>
          </div>
        </section>
      )}
      {canPublish && (
        <details className="panel">
          <summary>{t("Publicar atualização do site", "Publish website patch notes")}</summary>
          <form className="form-grid" onSubmit={submitNote}>
            <label>
              {t("Versão", "Version")}
              <input name="version" placeholder="1.0.1" required maxLength={14} />
            </label>
            <label>
              {t("Português (um item por linha)", "Portuguese (one item per line)")}
              <textarea name="pt" required maxLength={2500} />
            </label>
            <label>
              {t("Inglês (um item por linha)", "English (one item per line)")}
              <textarea name="en" required maxLength={2500} />
            </label>
            <div>
              <button className="button primary" disabled={busy}>
                {t("Publicar nota", "Publish patch note")}
              </button>
            </div>
          </form>
        </details>
      )}
      {access.isOwner && <Collaborators locale={locale} />}
    </div>
  );
}
