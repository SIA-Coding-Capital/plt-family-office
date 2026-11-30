// Liste les URL nouvelles du sitemap (dist/ vs site en ligne) pour IndexNow.
// Sortie : un tableau JSON d'URL sur stdout (vide si rien de neuf).
import { readFileSync, readdirSync } from 'node:fs';

const site = process.argv[2].replace(/\/$/, '');
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

const local = new Set(
  readdirSync('dist')
    .filter((f) => /^sitemap-\d+\.xml$/.test(f))
    .flatMap((f) => locs(readFileSync(`dist/${f}`, 'utf8'))),
);

let live = new Set();
try {
  const index = await fetch(`${site}/sitemap-index.xml`).then((r) => (r.ok ? r.text() : ''));
  for (const s of locs(index)) live = new Set([...live, ...locs(await fetch(s).then((r) => r.text()))]);
} catch {}

// Si le sitemap en ligne est illisible, on n'envoie rien plutôt que tout.
const nouvelles = live.size ? [...local].filter((u) => !live.has(u)) : [];
// Une nouvelle page modifie aussi l'accueil et le journal.
if (nouvelles.length) for (const u of [`${site}/`, `${site}/journal`]) if (local.has(u)) nouvelles.push(u);
process.stdout.write(JSON.stringify([...new Set(nouvelles)]));
