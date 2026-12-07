// Calendrier du Journal, calculé à chaque construction du site (reconstruit chaque matin).
//
// 1. Lancement : les PREMIER_LOT premiers articles (ordre_publication) sortent le jour du LANCEMENT,
//    puis un par jour : l'article n° N (N <= FIN_PREMIER_CALENDRIER) sort le jour LANCEMENT + N - PREMIER_LOT.
// 2. Article publié « à la main » : il fixe sa date dans son en-tête (date_publication).
// 3. Ensuite, deux articles par semaine (décision d'Estelle, 7 décembre 2026) : les articles sans
//    date_publication, au-delà du premier calendrier, prennent dans l'ordre de ordre_publication les
//    créneaux du mardi et du vendredi à partir de RYTHME_DEBUT. Chaque article publié à la main à partir
//    de RYTHME_DEBUT annule le premier créneau qui le suit, pour rester à deux articles par semaine.
//
// Seuls les articles déjà sortis (date <= aujourd'hui, heure de Paris) sont générés et liés.
import fs from 'node:fs';
import path from 'node:path';

export const LANCEMENT = process.env.PUBLICATION_START || '2026-10-20';
export const PREMIER_LOT = Number(process.env.PUBLICATION_FIRST_BATCH || 10);
export const FIN_PREMIER_CALENDRIER = 45;
export const RYTHME_DEBUT = process.env.PUBLICATION_RYTHME_DEBUT || '2026-12-08';
export const JOURS_DE_SORTIE = [2, 5]; // mardi, vendredi
const TOUT_AFFICHER = process.env.SHOW_ALL === '1';
// Chemin depuis la racine du projet : ce module est aussi copié dans le bundle de construction.
const DOSSIER = path.resolve(process.cwd(), 'src/content/journal');

const jourParis = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d);

export const aujourdhui = () => process.env.BUILD_DATE || jourParis();

const iso = (d) => d.toISOString().slice(0, 10);
const plusJours = (jour, n) => {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
const jourSemaine = (jour) => new Date(`${jour}T00:00:00Z`).getUTCDay();

// En-têtes utiles de tous les articles, lus directement dans les fichiers.
function lireEntetes(dossier = DOSSIER) {
  return fs
    .readdirSync(dossier)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const tete = fs.readFileSync(path.join(dossier, f), 'utf8').split('\n---')[0];
      return {
        slug: tete.match(/^slug:\s*(\S+)/m)?.[1],
        ordre: Number(tete.match(/^ordre_publication:\s*(\d+)/m)?.[1]),
        date: tete.match(/^date_publication:\s*['"]?(\d{4}-\d{2}-\d{2})/m)?.[1],
      };
    })
    .filter((a) => a.ordre);
}

// Date de sortie de chaque article, par ordre_publication.
export function calendrier(entetes = lireEntetes()) {
  const dates = new Map();
  const file = [];
  for (const a of entetes) {
    if (a.date) dates.set(a.ordre, a.date);
    else if (a.ordre <= FIN_PREMIER_CALENDRIER) dates.set(a.ordre, plusJours(LANCEMENT, Math.max(0, a.ordre - PREMIER_LOT)));
    else file.push(a.ordre);
  }
  file.sort((x, y) => x - y);

  // Articles publiés à la main pendant le rythme de deux par semaine : chacun annule un créneau.
  const aLaMain = entetes
    .filter((a) => a.date && a.date >= RYTHME_DEBUT)
    .map((a) => a.date)
    .sort();

  let jour = RYTHME_DEBUT;
  let i = 0;
  let aSauter = 0;
  while (i < file.length) {
    if (JOURS_DE_SORTIE.includes(jourSemaine(jour))) {
      // Articles à la main sortis avant ce créneau et pas encore compensés.
      while (aLaMain.length && aLaMain[0] < jour) {
        aLaMain.shift();
        aSauter++;
      }
      if (aSauter > 0) aSauter--;
      else dates.set(file[i++], jour);
    }
    jour = plusJours(jour, 1);
  }
  return dates;
}

let cache;
const dates = () => (cache ??= calendrier());

export const datePublication = (ordre) => dates().get(ordre);

export const estPublie = (ordre) => {
  if (TOUT_AFFICHER) return true;
  const d = datePublication(ordre);
  return Boolean(d) && d <= aujourdhui();
};

// Slugs publiés (utilisé par la config Markdown pour ne lier que les articles sortis).
export function slugsPublies(dossier = DOSSIER) {
  const entetes = lireEntetes(dossier);
  const cal = calendrier(entetes);
  const slugs = new Set();
  for (const a of entetes) {
    const d = cal.get(a.ordre);
    if (a.slug && (TOUT_AFFICHER || (d && d <= aujourdhui()))) slugs.add(a.slug);
  }
  return slugs;
}
