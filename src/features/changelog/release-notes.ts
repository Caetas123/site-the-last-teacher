export type Release = {
  name: string | null;
  body: string | null;
  published_at: string | null;
  html_url: string;
  tag_name: string;
  draft?: boolean;
  prerelease?: boolean;
};
export type Note = { version: string; date: string; url?: string; pt: string[]; en: string[] };
export function toPatches(releases: Release[]): Note[] {
  const grouped = new Map<string, Note>();
  for (const release of releases) {
    if (release.draft || release.prerelease || !release.published_at) continue;
    const version =
      (release.name ?? "").match(/\b\d+\.\d+\.\d+\b/)?.[0] ??
      release.tag_name.match(/\d+\.\d+\.\d+/)?.[0];
    if (!version || !release.html_url.startsWith("https://github.com/Caetas123/")) continue;
    const note = grouped.get(version) ?? {
      version,
      date: release.published_at,
      url: release.html_url,
      pt: [],
      en: [],
    };
    let language: "pt" | "en" | null = null;
    for (const raw of (release.body ?? "").split(/\r?\n/)) {
      const line = raw.trim();
      if (/^#{1,3}\s+.*(portugu[eê]s|pt-br)/i.test(line)) language = "pt";
      else if (/^#{1,3}\s+.*\benglish\b/i.test(line)) language = "en";
      else if (language && /^[-*]\s+/.test(line)) {
        const item = line
          .replace(/^[-*]\s+/, "")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .replace(/\*\*|\x60/g, "")
          .trim();
        if (item && !note[language].includes(item)) note[language].push(item);
      }
    }
    grouped.set(version, note);
  }
  return [...grouped.values()].sort((a, b) =>
    b.version.localeCompare(a.version, "en", { numeric: true }),
  );
}
