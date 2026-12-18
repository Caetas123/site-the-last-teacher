import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Activate } from "@/features/admin/activate";
import { isLocale, tr } from "@/lib/i18n";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function ActivatePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <div className="wrap inner">
      <h1>{tr(locale, "Ativar acesso à equipe", "Activate team access")}</h1>
      <Activate locale={locale} />
    </div>
  );
}
