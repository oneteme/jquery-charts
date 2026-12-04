/**
 * Moteur de recherche de la barre de recherche : analyse de la requête, comparaison insensible à la casse et aux accents,
 * et repérage des occurrences pour la surbrillance. Aucune dépendance au composant.
 */

/** Un critère de la requête : `mot`, `"expression exacte"`, `--exclu`, `colonne:valeur`. */
export interface SearchTerm {
  /** Texte recherché, déjà normalisé par `foldText`. */
  text: string;
  /** `--mot` : la ligne ne doit PAS le contenir. */
  exclude: boolean;
  /** `colonne:valeur` : limite le critère à cette colonne (clé). `null` = toutes les colonnes cherchées. */
  columnKey: string | null;
}

const COMBINING_MARKS = /\p{M}/gu;
const ASCII_ONLY = /^[\x00-\x7F]*$/;
const WHITESPACE = /\s/;

/** Minuscules sans accents : « Résumé » et « resume » deviennent identiques. */
export function foldText(value: string): string {
  return ASCII_ONLY.test(value) ? value.toLowerCase() : value.normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase();
}

/** Nom de colonne comparable : sans accents, sans casse, espaces réduits à un seul. */
function normalizeName(value: string): string {
  return foldText(value).replaceAll(/\s+/g, ' ').trim();
}

/** Table nom de colonne normalisé → clé, à partir de la clé, du libellé et du libellé sans espaces. La clé est prioritaire. */
export function buildColumnLookup(columns: Iterable<{ key: string; header?: string }>): Map<string, string> {
  const lookup = new Map<string, string>();
  const list = [...columns];
  const add = (name: string, key: string) => {
    const folded = normalizeName(name);
    if (folded && !lookup.has(folded)) lookup.set(folded, key);
  };
  list.forEach(column => add(column.key, column.key));
  list.forEach(column => {
    if (!column.header) return;
    add(column.header, column.key);
    add(column.header.replaceAll(/\s+/g, ''), column.key);
  });
  return lookup;
}

/**
 * Découpe la saisie en critères. Tous doivent être satisfaits (ET). `--mot` exclut la ligne qui le contient ; un `-`
 * isolé fait partie du texte. Un préfixe `nom:` n'est un filtre de colonne que si `nom` désigne une colonne connue, libellé
 * avec espaces compris (`temps de réponse:40ms`) : `17:54` ou `points:500` restent de simples textes.
 * Un `colonne:` encore sans valeur (saisie en cours) est ignoré.
 */
export function parseSearchQuery(query: string, columnLookup: ReadonlyMap<string, string>): SearchTerm[] {
  const terms: SearchTerm[] = [];
  const add = (value: string, exclude: boolean, columnKey: string | null) => {
    const text = foldText(value);
    if (text.trim()) terms.push({ text, exclude, columnKey });
  };
  let pos = 0;
  while (pos < query.length) {
    if (WHITESPACE.test(query[pos])) {
      pos++;
      continue;
    }
    const exclude = query.startsWith('--', pos);
    if (exclude) pos += 2;
    if (pos >= query.length || WHITESPACE.test(query[pos])) continue;

    if (query[pos] === '"') {
      // Une phrase non fermée court jusqu'à la fin de la saisie.
      const close = query.indexOf('"', pos + 1);
      add(close === -1 ? query.slice(pos + 1) : query.slice(pos + 1, close), exclude, null);
      pos = close === -1 ? query.length : close + 1;
      continue;
    }

    const column = matchColumn(query, pos, columnLookup);
    if (column) {
      const valueStart = column.colon + 1;
      let valueEnd: number;
      let value: string;
      if (query[valueStart] === '"') {
        const close = query.indexOf('"', valueStart + 1);
        value = query.slice(valueStart + 1, close === -1 ? query.length : close);
        valueEnd = close === -1 ? query.length : close + 1;
      } else {
        valueEnd = wordEnd(query, valueStart);
        value = query.slice(valueStart, valueEnd);
      }
      add(value, exclude, column.columnKey);
      pos = valueEnd;
      continue;
    }

    const end = wordEnd(query, pos);
    add(query.slice(pos, end), exclude, null);
    pos = end;
  }
  return terms;
}

/** Colonne désignée par `nom:` au début de `start` ; le nom peut contenir des espaces mais ne franchit ni guillemet ni fin de mot. */
function matchColumn(query: string, start: number, columnLookup: ReadonlyMap<string, string>): { columnKey: string; colon: number } | null {
  for (let i = start; i < query.length && query[i] !== '"'; i++) {
    if (query[i] === ':') {
      const columnKey = columnLookup.get(normalizeName(query.slice(start, i)));
      return columnKey === undefined ? null : { columnKey, colon: i };
    }
  }
  return null;
}

function wordEnd(query: string, from: number): number {
  let end = from;
  while (end < query.length && !WHITESPACE.test(query[end])) end++;
  return end;
}

/**
 * Évalue les critères sur une ligne. `allValues` (toutes les colonnes cherchées) n'est appelé que si un critère
 * global existe, `columnValue` que pour les critères ciblés ; les valeurs sont déjà normalisées par `foldText`.
 */
export function matchesSearch(
  terms: readonly SearchTerm[],
  allValues: () => readonly string[],
  columnValue: (columnKey: string) => string,
): boolean {
  let all: readonly string[] | null = null;
  for (const term of terms) {
    let found: boolean;
    if (term.columnKey !== null) {
      found = columnValue(term.columnKey).includes(term.text);
    } else {
      all ??= allValues();
      found = all.some(value => value.includes(term.text));
    }
    if (found === term.exclude) return false;
  }
  return true;
}

/** Plages `[début, fin[` du texte d'origine qui correspondent à l'un des critères (sans accents ni casse). */
export function findMatchRanges(text: string, needles: readonly string[]): Array<[number, number]> {
  if (!text || !needles.length) return [];
  let folded: string;
  let startOf: (index: number) => number;
  let endOf: (index: number) => number;
  if (ASCII_ONLY.test(text)) {
    folded = text.toLowerCase();
    startOf = index => index;
    endOf = index => index + 1;
  } else {
    // Un caractère d'origine peut produire 0 (accent isolé) ou plusieurs caractères normalisés : on garde la correspondance.
    const starts: number[] = [];
    const ends: number[] = [];
    let out = '';
    for (let i = 0; i < text.length;) {
      const char = String.fromCodePoint(text.codePointAt(i)!);
      const next = i + char.length;
      const normalized = foldText(char);
      for (let k = 0; k < normalized.length; k++) {
        starts.push(i);
        ends.push(next);
      }
      out += normalized;
      i = next;
    }
    folded = out;
    startOf = index => starts[index];
    endOf = index => ends[index];
  }

  const ranges: Array<[number, number]> = [];
  for (const needle of needles) {
    if (!needle) continue;
    for (let from = folded.indexOf(needle); from !== -1; from = folded.indexOf(needle, from + needle.length)) {
      ranges.push([startOf(from), endOf(from + needle.length - 1)]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

type HighlightRegistry = Set<Range>;
let sharedHighlight: HighlightRegistry | null | undefined;

/**
 * Surbrillance native (CSS Custom Highlight API) : aucune modification du DOM, elle fonctionne donc aussi sur les cellules
 * à template personnalisé. Un seul registre `jqt-search` est partagé par tous les tableaux de la page (chacun retire ses plages).
 * Retourne `null` si le navigateur ne la supporte pas.
 */
export function getSearchHighlight(): HighlightRegistry | null {
  if (sharedHighlight !== undefined) return sharedHighlight;
  const globals = globalThis as any;
  if (globals.CSS?.highlights && typeof globals.Highlight === 'function') {
    sharedHighlight = new globals.Highlight() as HighlightRegistry;
    globals.CSS.highlights.set('jqt-search', sharedHighlight);
  } else {
    sharedHighlight = null;
  }
  return sharedHighlight;
}
