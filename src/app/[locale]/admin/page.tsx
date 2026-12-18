import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Dashboard } from "@/features/admin/dashboard";
import { isLocale, tr } from "@/lib/i18n";
import { supportAvailable } from "@/server/infrastructure";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <div className="wrap inner team-access">
      <h1>{tr(locale, "Área da equipe", "Team access")}</h1>
      <Dashboard locale={locale} available={supportAvailable()} />
    </div>
  );
}
