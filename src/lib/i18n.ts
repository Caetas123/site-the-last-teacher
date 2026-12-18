export type Locale = "pt-br" | "en";
export const isLocale = (value: string): value is Locale => value === "pt-br" || value === "en";
export const lang = (locale: Locale) => (locale === "pt-br" ? "pt-BR" : "en");
export const tr = (locale: Locale, pt: string, en: string) => (locale === "pt-br" ? pt : en);
export function chooseLocale(country: string | null, preference?: string): Locale {
  if (preference && isLocale(preference)) return preference;
  return ["BR", "PT"].includes(country?.toUpperCase() ?? "") ? "pt-br" : "en";
}
export const project = {
  download:
    "https://github.com/Caetas123/launcher-the-last-teacher/releases/latest/download/TheLastTeacher-Setup-win-x64.exe",
  game: "https://github.com/Caetas123/game-the-last-teacher",
  launcher: "https://github.com/Caetas123/launcher-the-last-teacher",
  url: process.env.SITE_ORIGIN ?? "https://the-last-teacher.vercel.app",
};
