"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { tr, type Locale } from "@/lib/i18n";
import { ClientError, jsonRequest } from "@/features/support/client";
import {
  accessModeText,
  normalizePermissions,
  permissions,
  permissionText,
  type AccessMode,
  type Permission,
} from "./permissions";

type Member = {
  user_id: string;
  email: string;
  active: boolean;
  pending: boolean;
  permissions: Permission[];
  access_mode: AccessMode;
  single_session_used: boolean;
  single_session_active: boolean;
};
type Invitation = { invite: string };

function permissionValues(data: FormData) {
  return normalizePermissions(permissions.filter((permission) => data.has(permission)));
}

function PermissionFields({ locale, selected }: { locale: Locale; selected: Permission[] }) {
  return (
    <fieldset>
      <legend>{tr(locale, "Permissões", "Permissions")}</legend>
      {permissions.map((permission) => (
        <label key={permission}>
          <input name={permission} type="checkbox" defaultChecked={selected.includes(permission)} />
          <span>{permissionText(locale, permission)}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function Collaborators({ locale }: { locale: Locale }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [invite, setInvite] = useState("");
  const t = useCallback((pt: string, en: string) => tr(locale, pt, en), [locale]);
  const refresh = useCallback(async () => {
    const { rows } = await jsonRequest<{ rows: Member[] }>("/api/admin/collaborators");
    setMembers(rows);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh().catch(() =>
        setError(t("Não foi possível carregar a equipe.", "Could not load the team.")),
      );
    }, 0);
    return () => clearTimeout(timer);
  }, [refresh, t]);

  function showInvite(invitation: Invitation) {
    setInvite(window.location.origin + "/" + locale + "/admin/activate#" + invitation.invite);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    setInvite("");
    try {
      await action();
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof ClientError && reason.message === "email_exists"
          ? t("Já existe uma conta para esse e-mail.", "An account already exists for this email.")
          : t(
              "Não foi possível salvar. Confira as permissões e tente novamente.",
              "Could not save. Check the permissions and try again.",
            ),
      );
    } finally {
      setBusy(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form);
    void run(async () => {
      showInvite(
        await jsonRequest<Invitation>("/api/admin/collaborators", "POST", {
          email: data.get("email"),
          accessMode: data.get("accessMode"),
          permissions: permissionValues(data),
        }),
      );
      form.reset();
    });
  }

  return (
    <details className="panel">
      <summary>{t("Colaboradores", "Collaborators")}</summary>
      <div className="form-grid">
        <form className="form-grid" onSubmit={add}>
          <h2>{t("Adicionar colaborador", "Add collaborator")}</h2>
          <label>
            {t("E-mail do colaborador", "Collaborator email")}
            <input name="email" type="email" required maxLength={160} />
          </label>
          <label>
            {t("Tipo de conta", "Account type")}
            <select name="accessMode" defaultValue="permanent" aria-describedby="account-mode-help">
              <option value="permanent">{accessModeText(locale, "permanent")}</option>
              <option value="single_session">{accessModeText(locale, "single_session")}</option>
            </select>
          </label>
          <small id="account-mode-help">
            {t(
              "A conta de uso único permite uma sessão de até uma hora. Ao sair ou expirar, o acesso termina.",
              "A single-use account permits one session of up to one hour. Signing out or expiry ends access.",
            )}
          </small>
          <PermissionFields locale={locale} selected={["reports_read"]} />
          <div>
            <button className="button primary" disabled={busy}>
              {t("Criar convite", "Create invitation")}
            </button>
          </div>
        </form>
        {invite && (
          <div className="notice">
            <label>
              {t("Link de convite", "Invitation link")}
              <input readOnly value={invite} onFocus={(event) => event.currentTarget.select()} />
            </label>
            <p>
              {t(
                "Compartilhe o link em particular. Ele vale por 48 horas e funciona uma vez.",
                "Share this link privately. It lasts 48 hours and works once.",
              )}
            </p>
            <button
              className="button"
              onClick={() => {
                void navigator.clipboard
                  .writeText(invite)
                  .then(() => setMessage(t("Link copiado.", "Link copied.")))
                  .catch(() =>
                    setMessage(t("Selecione o link para copiar.", "Select the link to copy it.")),
                  );
              }}
            >
              {t("Copiar link", "Copy link")}
            </button>
          </div>
        )}
        {message && <p role="status">{message}</p>}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {members.map((member) => (
          <form
            className="panel form-grid"
            key={member.user_id}
            aria-label={member.email}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void run(async () => {
                await jsonRequest("/api/admin/collaborators/" + member.user_id, "PATCH", {
                  action: "access",
                  active: data.has("active"),
                  permissions: permissionValues(data),
                });
                setMessage(t("Acesso atualizado.", "Access updated."));
              });
            }}
          >
            <strong>{member.email}</strong>
            <small>{accessModeText(locale, member.access_mode)}</small>
            <small>
              {!member.active
                ? t("Suspenso", "Suspended")
                : member.pending
                  ? t("Convite pendente", "Invitation pending")
                  : member.access_mode === "permanent"
                    ? t("Ativo", "Active")
                    : member.single_session_active
                      ? t("Sessão em andamento", "Session in progress")
                      : member.single_session_used
                        ? t("Acesso utilizado", "Access used")
                        : t("Aguardando primeiro acesso", "Waiting for first sign-in")}
            </small>
            <PermissionFields locale={locale} selected={member.permissions} />
            <label>
              <input name="active" type="checkbox" defaultChecked={member.active} />
              <span>{t("Acesso ativo", "Active access")}</span>
            </label>
            <div className="row">
              <button className="button primary" disabled={busy}>
                {t("Salvar permissões", "Save permissions")}
              </button>
              {member.pending && member.active && (
                <button
                  className="button"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      showInvite(
                        await jsonRequest<Invitation>(
                          "/api/admin/collaborators/" + member.user_id,
                          "PATCH",
                          { action: "invite" },
                        ),
                      );
                    })
                  }
                >
                  {t("Gerar outro convite", "Renew invitation")}
                </button>
              )}
            </div>
          </form>
        ))}
      </div>
    </details>
  );
}
