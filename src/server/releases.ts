import "server-only";
import { unstable_cache } from "next/cache";
import game from "../../data/releases-game.json";
import launcher from "../../data/releases-launcher.json";
import { db } from "./infrastructure";
import { toPatches, type Release, type Note } from "@/features/changelog/release-notes";

const sources = {
  game: { repo: "game-the-last-teacher", snapshot: game },
  launcher: { repo: "launcher-the-last-teacher", snapshot: launcher },
};
async function fetchReleases(repo: string) {
  const all: Release[] = [];
  for (let page = 1; ; page++) {
    const result = await fetch(
      `https://api.github.com/repos/Caetas123/${repo}/releases?per_page=100&page=${page}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          ...(process.env.GITHUB_RELEASES_TOKEN
            ? { Authorization: "Bearer " + process.env.GITHUB_RELEASES_TOKEN }
            : {}),
        },
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      },
    );
    if (!result.ok) throw new Error("GitHub releases unavailable");
    const rows = (await result.json()) as Release[];
    all.push(...rows);
    if (!result.headers.get("link")?.includes('rel="next"')) return all;
    if (page === 25) throw new Error("GitHub release pagination limit exceeded");
  }
}
const cachedPatches = unstable_cache(
  async (repo: string) => toPatches(await fetchReleases(repo)),
  ["github-release-notes-v1"],
  { revalidate: 900 },
);

export async function getPatches(product: keyof typeof sources): Promise<Note[]> {
  const source = sources[product];
  try {
    return await cachedPatches(source.repo);
  } catch {
    return toPatches(source.snapshot);
  }
}
const initial: Note = {
  version: "1.0.0",
  date: "",
  pt: [
    "O site oficial reúne o download do launcher, o histórico das versões e os canais de suporte.",
  ],
  en: ["The official site brings together the launcher download, release history and support."],
};
export async function getSitePatches(): Promise<Note[]> {
  try {
    const rows = await db()<
      Array<{ version: string; published_at: Date; pt: string[]; en: string[] }>
    >`select version,published_at,pt,en from public.site_patches order by published_at desc,version desc`;
    return rows.length
      ? rows.map((row) => ({
          version: row.version,
          date: new Date(row.published_at).toISOString(),
          pt: row.pt,
          en: row.en,
        }))
      : [initial];
  } catch {
    return [initial];
  }
}
