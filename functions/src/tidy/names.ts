import { config } from '@mimmo/shared/config';
import { topicKey } from '@mimmo/shared/text/terms';

/**
 * Common Italian, German, French and Spanish words that show a topic name isn't
 * English (D10: topic names are always English). A heuristic on top of the prompt's
 * rule: non-ASCII letters are refused outright, and these words catch the rest.
 * Words that start English place names (el, los, las, del, des, du, die) are left out.
 */
const FOREIGN_WORDS = new Set(
  [
    // function words
    'di della delle dei degli il lo gli e per nel nella con',
    'und der das fur mit von zum zur',
    'et les pour avec aux',
    // frequent topic words
    'ricetta ricette viaggio viaggi libro libri cucina salute lavoro casa cibo dolci',
    'pasticceria pasticcerie ristorante ristoranti musica scienza filosofia storia arte',
    'luoghi notizie appunti varie altro',
    'rezept rezepte reisen kochen gesundheit arbeit musik geschichte',
    'recette recettes voyage voyages livres sante travail histoire',
    'receta recetas viaje viajes libros salud trabajo historia comida',
  ]
    .join(' ')
    .split(' '),
);

/** Letters, digits and the few signs a short English name needs. ASCII only. */
const ALLOWED = /^[A-Za-z0-9][A-Za-z0-9 &'+.,/-]*$/;

export type NameCheck = { ok: true; name: string } | { ok: false; why: string };

/**
 * Checks a topic name the tidy-up wants to write (TDD §8 step 3: English names):
 * single spaces, first letter upper case, short, ASCII, no foreign words.
 */
export function checkTopicName(raw: unknown): NameCheck {
  const name = (typeof raw === 'string' ? raw : '').replace(/\s+/g, ' ').trim();
  if (!name || !topicKey(name)) return { ok: false, why: 'empty name' };
  if (name.length > config.tidyMaxNameChars) return { ok: false, why: 'name too long' };
  if (name.split(' ').length > config.tidyMaxNameWords) return { ok: false, why: 'name too long' };
  if (!ALLOWED.test(name)) return { ok: false, why: 'name is not plain English' };
  if (!/[A-Za-z]/.test(name)) return { ok: false, why: 'name has no letters' };
  // Whole words only: "E-commerce" is not the Italian "e".
  const words = name
    .toLowerCase()
    .split(' ')
    .map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''));
  if (words.some((w) => FOREIGN_WORDS.has(w))) return { ok: false, why: 'name is not in English' };
  return { ok: true, name: name.charAt(0).toUpperCase() + name.slice(1) };
}
