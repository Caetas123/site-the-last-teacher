"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { tr, type Locale } from "@/lib/i18n";
import { ClientError, jsonRequest } from "@/features/support/client";

export function Activate({ locale }: { locale: Locale }) {
  const t = (pt: string, en: string) => tr(locale, pt, en);
  const [error, setError] = useState("");
  const [activated, setActivated] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = data.get("password");
    if (password !== data.get("confirmation")) {
      setError(t("As senhas são diferentes.", "The passwords do not match."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await jsonRequest("/api/admin/activate", "POST", {
        invite: location.hash.slice(1),
        password,
      });
      history.replaceState(null, "", location.pathname);
      setActivated(true);
    } catch (reason) {
      setError(
        reason instanceof ClientError && ["validation", "invalid_invite"].includes(reason.message)
          ? t(
              "Confira o link e use uma senha entre 14 e 72 caracteres. Se o convite expirou, peça outro ao responsável.",
              "Check the link and use a password with 14 to 72 characters. If the invitation expired, ask the owner for a new one.",
            )
          : t(
              "Não foi possível ativar seu acesso. Tente novamente.",
              "Could not activate your access. Try again.",
            ),
      );
    } finally {
      setBusy(false);
    }
  }
  if (activated)
    return (
      <div className="panel">
        <p role="status">{t("Acesso ativado.", "Access activated.")}</p>
        <Link className="button primary" href={`/${locale}/admin`}>
          {t("Abrir área da equipe", "Open team access")}
        </Link>
      </div>
    );
  return (
    <form className="panel login form-grid" onSubmit={submit}>
      <label>
        {t("Escolha sua senha", "Choose your password")}
        <input
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={14}
          maxLength={72}
          required
        />
      </label>
      <label>
        {t("Confirme a senha", "Confirm password")}
        <input
          type="password"
          name="confirmation"
          autoComplete="new-password"
          minLength={14}
          maxLength={72}
          required
        />
      </label>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div>
        <button className="button primary" disabled={busy}>
          {t("Ativar acesso", "Activate access")}
        </button>
      </div>
    </form>
  );
}
