import { z } from "zod";
import { tr, type Locale } from "@/lib/i18n";

export const permissions = [
  "reports_read",
  "reports_triage",
  "reports_delete",
  "patches_publish",
] as const;
export type Permission = (typeof permissions)[number];
export type TeamAccess = { isOwner: boolean; permissions: Permission[] };
export const normalizePermissions = (entries: Permission[]) =>
  permissions.filter(
    (permission) =>
      entries.includes(permission) ||
      (permission === "reports_read" &&
        (entries.includes("reports_triage") || entries.includes("reports_delete"))),
  );
export const permissionSchema = z
  .array(z.enum(permissions))
  .min(1)
  .max(permissions.length)
  .transform(normalizePermissions);
export const allows = (access: TeamAccess | null, permission: Permission) =>
  Boolean(access && (access.isOwner || access.permissions.includes(permission)));
export function permissionText(locale: Locale, permission: Permission) {
  const labels: Record<Permission, [string, string]> = {
    reports_read: ["Ver relatos e anexos", "Read reports and attachments"],
    reports_triage: ["Alterar a situação dos relatos", "Change report status"],
    reports_delete: ["Excluir relatos", "Delete reports"],
    patches_publish: ["Publicar notas do site", "Publish website patch notes"],
  };
  return tr(locale, ...labels[permission]);
}
