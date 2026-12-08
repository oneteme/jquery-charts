import { buildColumnLookup, findMatchRanges, foldText, matchesSearch, parseSearchQuery } from './table.search';

describe('table.search', () => {
  const lookup = buildColumnLookup([
    { key: 'status', header: 'Statut' },
    { key: 'responseTime', header: 'Temps de réponse' },
    { key: 'host' },
  ]);
  const parse = (query: string) => parseSearchQuery(query, lookup);

  describe('foldText', () => {
    it('retire la casse et les accents', () => {
      expect(foldText('Résumé À LA Française')).toBe('resume a la francaise');
    });
  });

  describe('parseSearchQuery', () => {
    it('sépare les mots, les phrases, les exclusions et les colonnes', () => {
      expect(parse('get "exact phrase" --skip statut:ko')).toEqual([
        { text: 'get', exclude: false, columnKey: null },
        { text: 'exact phrase', exclude: false, columnKey: null },
        { text: 'skip', exclude: true, columnKey: null },
        { text: 'ko', exclude: false, columnKey: 'status' },
      ]);
    });

    it('garde un tiret simple en début de mot comme texte', () => {
      expect(parse('-skip')).toEqual([{ text: '-skip', exclude: false, columnKey: null }]);
    });

    it('reconnaît un libellé de colonne contenant des espaces', () => {
      expect(parse('temps de réponse:40ms')).toEqual([{ text: '40ms', exclude: false, columnKey: 'responseTime' }]);
      expect(parse('get temps de réponse:40ms')).toEqual([
        { text: 'get', exclude: false, columnKey: null },
        { text: '40ms', exclude: false, columnKey: 'responseTime' },
      ]);
    });

    it('résout une colonne par clé, libellé ou libellé sans espaces, sans tenir compte de la casse ni des accents', () => {
      expect(parse('STATUS:a')[0].columnKey).toBe('status');
      expect(parse('statut:a')[0].columnKey).toBe('status');
      expect(parse('tempsderéponse:a')[0].columnKey).toBe('responseTime');
      expect(parse('responsetime:a')[0].columnKey).toBe('responseTime');
    });

    it('accepte une valeur entre guillemets pour une colonne et une exclusion ciblée', () => {
      expect(parse('--host:"my host"')).toEqual([{ text: 'my host', exclude: true, columnKey: 'host' }]);
    });

    it('garde le texte brut quand le préfixe n\'est pas une colonne', () => {
      expect(parse('17:54:52')).toEqual([{ text: '17:54:52', exclude: false, columnKey: null }]);
      expect(parse('http://x')).toEqual([{ text: 'http://x', exclude: false, columnKey: null }]);
    });

    it('ignore les critères vides ou en cours de saisie', () => {
      expect(parse('status:')).toEqual([]);
      expect(parse('--')).toEqual([]);
      expect(parse('  ""  ')).toEqual([]);
      expect(parse('')).toEqual([]);
    });

    it('accepte une phrase non fermée jusqu\'à la fin de la saisie', () => {
      expect(parse('"get us')).toEqual([{ text: 'get us', exclude: false, columnKey: null }]);
    });

    describe('cellules vides', () => {
      const parseEmpty = (query: string) => parseSearchQuery(query, lookup, ['N/A', 'null', 'vide']);

      it('reconnaît colonne:"" et son exclusion', () => {
        expect(parseEmpty('statut:""')).toEqual([{ text: '', exclude: false, columnKey: 'status', empty: true }]);
        expect(parseEmpty('--host:""')).toEqual([{ text: '', exclude: true, columnKey: 'host', empty: true }]);
        expect(parse('statut:""')).toEqual([{ text: '', exclude: false, columnKey: 'status', empty: true }]);
      });

      it('ignore colonne:" tant que le guillemet n\'est pas fermé', () => {
        expect(parseEmpty('statut:"')).toEqual([]);
      });

      it('reconnaît N/A, null et vide sans tenir compte de la casse, en recherche libre ou après colonne:', () => {
        expect(parseEmpty('n/a')).toEqual([{ text: '', exclude: false, columnKey: null, empty: true }]);
        expect(parseEmpty('--NULL')).toEqual([{ text: '', exclude: true, columnKey: null, empty: true }]);
        expect(parseEmpty('host:Vide')).toEqual([{ text: '', exclude: false, columnKey: 'host', empty: true }]);
      });

      it('ne confond pas un mot qui contient « vide » ou un mot entre guillemets avec une cellule vide', () => {
        expect(parseEmpty('vidéo')).toEqual([{ text: 'video', exclude: false, columnKey: null }]);
        expect(parseEmpty('"null"')).toEqual([{ text: 'null', exclude: false, columnKey: null }]);
        expect(parseEmpty('host:"vide"')).toEqual([{ text: 'vide', exclude: false, columnKey: 'host' }]);
      });

      it('laisse "" global ignoré', () => {
        expect(parseEmpty('  ""  ')).toEqual([]);
      });
    });
  });

  describe('matchesSearch', () => {
    const row = { status: 'ko', host: 'localhost', team: '' } as Record<string, string | null>;
    const run = (query: string, values: Record<string, string | null> = row) =>
      matchesSearch(parse(query), () => Object.values(values), key => values[key] ?? '');
    const runEmpty = (query: string, values: Record<string, string | null>) =>
      matchesSearch(parseSearchQuery(query, lookup, ['n/a']), () => Object.values(values), key => values[key] ?? null);

    it('trouve les cellules vides, globalement ou par colonne, et exclut les renseignées', () => {
      const withTeam = { status: 'ko', host: '', team: 'a' };
      expect(runEmpty('n/a', { status: 'ko', host: 'x' })).toBeFalse();
      expect(runEmpty('n/a', withTeam)).toBeTrue();
      expect(runEmpty('host:""', withTeam)).toBeTrue();
      expect(runEmpty('status:""', withTeam)).toBeFalse();
      expect(runEmpty('--host:""', withTeam)).toBeFalse();
      expect(runEmpty('--status:""', withTeam)).toBeTrue();
    });

    it('traite une valeur inconnue (lazy non chargée) comme ni vide ni renseignée', () => {
      const unknown = { status: null as string | null, host: 'x' };
      expect(runEmpty('status:""', unknown)).toBeFalse();
      expect(runEmpty('n/a', unknown)).toBeFalse();
      expect(runEmpty('status:ko', unknown)).toBeFalse();
    });

    it('exige chaque critère, toutes colonnes confondues', () => {
      expect(run('local ko')).toBeTrue();
      expect(run('local ok')).toBeFalse();
    });

    it('applique exclusions et ciblage', () => {
      expect(run('--ko')).toBeFalse();
      expect(run('--ok')).toBeTrue();
      expect(run('-ko')).toBeFalse();
      expect(run('statut:ko')).toBeTrue();
      expect(run('host:ko')).toBeFalse();
      expect(run('--host:ko')).toBeTrue();
    });

    it('ne calcule les valeurs globales que si un critère global existe', () => {
      let calls = 0;
      matchesSearch(parse('statut:ko'), () => { calls++; return []; }, key => row[key]);
      expect(calls).toBe(0);
    });
  });

  describe('findMatchRanges', () => {
    it('retourne les plages dans le texte d\'origine', () => {
      expect(findMatchRanges('Get /users GET', ['get'])).toEqual([[0, 3], [11, 14]]);
    });

    it('ignore les accents tout en gardant les positions d\'origine', () => {
      expect(findMatchRanges('Un résumé complet', ['resume'])).toEqual([[3, 9]]);
    });

    it('fusionne les plages qui se chevauchent', () => {
      expect(findMatchRanges('abcdef', ['abcd', 'cdef'])).toEqual([[0, 6]]);
    });

    it('ne retourne rien sans texte ni critère', () => {
      expect(findMatchRanges('', ['a'])).toEqual([]);
      expect(findMatchRanges('abc', [])).toEqual([]);
    });
  });
});
