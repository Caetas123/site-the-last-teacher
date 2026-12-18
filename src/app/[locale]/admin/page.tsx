import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Dashboard } from "@/features/admin/dashboard";
import { isLocale, tr } from "@/lib/i18n";
import { admin, supportAvailable, teamAccess } from "@/server/infrastructure";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const access = await admin()
    .then(teamAccess)
    .catch(() => null);
  return (
    <div className="wrap inner">
      <h1>{tr(locale, "Área da equipe", "Team access")}</h1>
      <Dashboard locale={locale} initialAccess={access} available={supportAvailable()} />
    </div>
  );
}
