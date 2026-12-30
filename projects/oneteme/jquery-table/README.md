# @oneteme/jquery-table

Bibliothèque Angular qui encapsule Angular Material Table avec une API orientée configuration runtime.

> **Documentation et démonstrations** : [ouvrir l'application de documentation](https://oneteme.github.io/jquery-charts/)
>
> La documentation interactive présente les colonnes configurables, la recherche, le Group by, les slices, les préférences et l'intégration avec l'Organizer.

## Nouveautés intégrées

- préférences persistantes par tableau via `TablePreferencesConfig` et `localStorage` ;
- export CSV limité aux lignes filtrées et aux colonnes visibles, avec transformation personnalisable ;
- Group by avec pagination indépendante et slices dynamiques depuis le menu View ;
- colonnes lazy avec états `idle`, `loading`, `loaded` et `error` ;
- snapshots de configuration pour conserver les colonnes visibles, l'ordre, les largeurs, le tri, le regroupement et les filtres.

## Features

- Configuration déclarative du tableau via `TableProvider`
- Colonnes optionnelles ajoutables/supprimables à l'exécution via menu View
- Réordonnancement des colonnes par glisser-déposer
- Tri natif Material par colonne
- Recherche textuelle temps réel
- Pagination standard et pagination par groupe
- **Group by** : regroupement des lignes par colonne, groupes pliables/dépliables, pagination indépendante par groupe
- **Slice panel** : filtres catégoriels latéraux, statiques (prédéfinis) ou dynamiques (colonne  valeurs uniques), multi-sélection configurable
- **Chargement paresseux** (lazy) de colonnes : `lazy: true` + `lazyLoader` dans la config (la colonne n'est demandée qu'à son activation)
- Rendus de cellule personnalisés via directive `jqtCellDef`
- État de chargement (`isLoading`) et état vide configurable
- Événement de clic sur ligne (`rowSelected`)
- CSS variables pour la personnalisation visuelle complète
- Compatible mode allégé : `[dataSource]` + `[displayedColumns]` sans `config`
- Intégration `@oneteme/jquery-core` (`DataProvider`)

## Installation

```bash
npm install @oneteme/jquery-core @oneteme/jquery-table @angular/material @angular/cdk
```

Avec Angular 16 à 20 (versions 0.1.x), en remplaçant `18` par votre majeure Angular : `npm install @oneteme/jquery-table@ng16 @angular/material@18 @angular/cdk@18`.

---

## Utilisation rapide

```ts
import { TableComponent, TableProvider, col } from '@oneteme/jquery-table';

interface Row {
  id: number;
  name: string;
  status: 'active' | 'inactive';
  team: string;
}

@Component({
  imports: [TableComponent],
  template: `<jquery-table [config]="table" [data]="rows" (rowSelected)="onRow($event)"></jquery-table>`,
})
export class DemoComponent {
  rows: Row[] = [];

  table: TableProvider<Row> = {
    title: 'Utilisateurs',
    columns: [
      col('id',     'ID'),
      col('name',   'Nom',    { sortable: true }),
      col('status', 'Statut', { sliceable: true }),
      col('team',   'Équipe', { groupable: true, optional: true }),
    ],
    slices: [
      {
        title: 'Statut',
        columnKey: 'status',
        categories: [
          { key: 'active',   label: 'Actif',   filter: r => r.status === 'active' },
          { key: 'inactive', label: 'Inactif', filter: r => r.status === 'inactive' },
        ],
      },
    ],
    search:     { enabled: true },
    pagination: { enabled: true, pageSize: 20 },
    view:       { enabled: true, enableColumnDragDrop: true },
    export:     { enabled: true, filename: 'utilisateurs' },
  };

  onRow(row: Row) { console.log(row); }
}
```

---

## Mode allégé  compatibilité `dataSource` / `displayedColumns`

Pour une migration minimale depuis une `mat-table` existante :

```html
<jquery-table
  [dataSource]="rows"
  [displayedColumns]="['id', 'name', 'status']"
  [columnLabels]="{ id: 'ID', name: 'Nom', status: 'Statut' }"
  [isLoading]="loading"
></jquery-table>
```

Le `config` complet reste disponible pour activer les fonctionnalités avancées.

---

## API  `TableComponent`

### Inputs

| Propriété | Type | Description |
|-----------|------|-------------|
| `config` | `TableProvider<T>` | Configuration principale (colonnes, données, comportements) |
| `data` | `T[]` | Données en entrée directe (remplace `config.data`) |
| `dataSource` | `T[] \| { data: T[] }` | Alias compatibilité Material |
| `displayedColumns` | `string[]` | Alias compatibilité Material  clés de colonnes à afficher |
| `columnsConfig` | `TableColumnProvider<T>[]` | Configuration des colonnes (remplace `config.columns`) |
| `columnLabels` | `Record<string, string>` | Labels des colonnes pour le mode allégé |
| `isLoading` | `boolean` | Affiche l'état de chargement (défaut : `false`) |
| `lazyError` | `boolean` | `true` quand la requête relancée après `lazyColumnsRequested` échoue : les colonnes lazy en attente affichent « Réessayer » (voir colonnes lazy) |
| `view` | `TableViewConfig` | Surcharge `config.view` si défini (mode HTML) |

### Outputs

| Événement | Payload | Description |
|-----------|---------|-------------|
| `rowSelected` | `T` | Ligne cliquée |
| `sortChange` | `{ active: string; direction: 'asc'\|'desc'\|'' }` | Changement de tri (colonne + direction) |
| `pageChange` | `{ pageIndex: number; pageSize: number }` | Changement de page ou de taille de page |
| `searchChange` | `string` | Frappe dans la barre de recherche |
| `groupByChange` | `string \| null` | Group by activé (clé) ou désactivé (`null`) |
| `columnsChange` | `string[]` | Colonnes visibles modifiées (clés dans l'ordre d'affichage) |
| `lazyColumnsRequested` | `string[]` | Clés cumulées des colonnes `lazy` demandées, émises à l'activation d'une nouvelle colonne (voir colonnes lazy) |
| `columnAdded` | `TableColumnProvider<T>` | Colonne ajoutée aux colonnes actives |
| `columnRemoved` | `TableColumnProvider<T>` | Colonne retirée des colonnes actives |
| `categorySelected` | `string` | Catégorie de slice sélectionnée |
| `addRequested` | `void` | Clic sur le bouton d'ajout de colonne |

---

## API — `TableProvider<T>`

```ts
interface TableProvider<T = any> {
  columns?:      TableColumnProvider<T>[];
  title?:        string;

  slices?:            SliceConfig<T>[];    // Filtres catégoriels (slice panel)
  enableSliceToggle?: boolean;             // Défaut : true

  search?:       TableSearchConfig;
  pagination?:   TablePaginationConfig;
  view?:         TableViewConfig;
  labels?:       TableLabelsConfig;
  export?:       TableExportConfig<T>;
  lazyLoader?:   (lazyColumns: string[]) => Observable<T[]>;  // Charge les colonnes lazy (lignes complètes)
  initialLazyColumns?: string[];          // Colonnes lazy déjà présentes dans le premier data (voir getInitialLazyColumns)
  preferences?:  TablePreferencesConfig;  // Sauvegarde dans localStorage
  pinning?:      TablePinningConfig;      // Épinglage de colonnes à gauche (activé par défaut)
  columnMinWidth?: number;                // Largeur minimale en px des colonnes sans minWidth ni width (aucune valeur par défaut)

  defaultSort?:     { active: string; direction: 'asc' | 'desc' };
  defaultGroupBy?: string | null;          // Group by initial au chargement
  rowClass?:       (row: T, index: number) => string | string[] | Record<string, boolean>;
  onRowSelected?:  (row: T, event: MouseEvent | null) => void; // Alternative au Output (rowSelected)
}
```

> **Note** : les données (`data`) et l’état de chargement (`isLoading`) sont des `@Input` séparés
> sur le composant, pas des champs de `TableProvider`.

---

## API — `TableColumnProvider<T>`

```ts
interface TableColumnProvider<T = any> {
  key:        string;
  header?:    string;                  // Label de l'entête
  icon?:      string;                  // Icône Material (affiché dans l'entête)
  iconFontSet?: 'material-icons-outlined' | 'material-symbols-outlined'; // Police de l'icône, défaut: material-icons-outlined (entête et menus)
  iconSvg?:   string;                  // Icône SVG brute (`<svg>…</svg>`), prioritaire sur icon (entête et menus) ; nettoyée par liste blanche (scripts, handlers on*, href, style, foreignObject, use, image retirés)
  value?:     DataProvider<any>;       // (row, index) => valeur affichée
  sortValue?: DataProvider<any>;       // Valeur pour le tri si différente de value
  sortable?:  boolean;
  width?:     string;                  // Largeur CSS en px uniquement pour le calcul min-width (ex: '120px')
                                       // Les unités %, em, rem sont ignorées dans le calcul de tableMinWidth
  minWidth?:  number;                  // Largeur minimale en px. Aucune valeur par défaut : sans minWidth, la colonne peut être réduite à 0 px

  optional?:  boolean;                 // Colonne masquée par défaut, ajoutables via View menu (implicite pour une colonne lazy)
  removable?: boolean;                 // Peut être retirée manuellement

  groupable?: boolean;                 // Disponible comme critère de regroupement dans View menu
  sliceable?: boolean;                 // Disponible comme slice dynamique dans View menu
  inFieldsMenu?: boolean;              // false : absente du menu Champs (Organizer). Pour une colonne sans header, toujours affichée
  searchValue?: DataProvider<string>;  // Valeur utilisée par la recherche texte (si différente de value)

  lazy?: true;                         // Absente de la requête de base, forcément optionnelle : demandée à sa première activation
}
```

Une colonne **sans `header`** n'apparaît pas dans le menu Champs si elle porte `inFieldsMenu: false`. Elle reste affichée par défaut : `optional: true` et `lazy: true` sont refusés (erreur explicite) pour ce cas, car la colonne ne pourrait plus être réactivée depuis le menu. Sans `inFieldsMenu: false`, elle apparaît dans le menu Champs avec un libellé dérivé de sa clé. Elle reste exclue du Group by et du Slice by, sauf `groupable: true` / `sliceable: true`.

---

## Helper `col()`

Raccourci pour déclarer une colonne sans verbosité :

```ts
import { col } from '@oneteme/jquery-table';

col<T>(key: string, header: string, overrides?: Partial<TableColumnProvider<T>>): TableColumnProvider<T>

columns: [
  col('name',   'Nom'),
  col('status', 'Statut', { sortable: false, groupable: true }),
  col('team',   'Équipe', { optional: true }),
  col('score',  'Score',  { value: (row) => row.score.toFixed(2), sortable: true }),
]
```

---

## API — Sous-configurations

### `TableSearchConfig`

```ts
interface TableSearchConfig {
  enabled?:       boolean;
  initialQuery?:  string;     // Terme de recherche pré-rempli au chargement
  searchColumns?: string[];   // Restreint la recherche à ces clés de colonnes
}
```

**Syntaxe de la recherche** (insensible à la casse et aux accents) :

| Saisie | Effet |
|---|---|
| `get users` | Tous les mots doivent être présents, dans n'importe quelles colonnes (ET) |
| `"get users"` | Expression exacte |
| `--ko` | Exclut les lignes contenant ce mot (`--"deux mots"` accepté) ; un `-` seul reste du texte |
| `statut:ko` | Limite le critère à une colonne, désignée par sa `key`, son `header` ou son `header` sans espaces |
| `--statut:ko` | Exclusion ciblée sur une colonne |
| `N/A` | Lignes ayant au moins une cellule vide (`null`, `undefined`, `''`). Mot exact, pas sous-chaîne |
| `statut:""` | Cellules vides de cette colonne (`statut:N/A` équivaut) |
| `--statut:""` | Cellules renseignées de cette colonne |
| `"N/A"` | Entre guillemets, le mot est cherché comme texte ordinaire (pas comme cellule vide) |

Un préfixe `nom:` n'est interprété que si `nom` est une colonne connue : `17:54` ou `http://x` restent de simples textes. `searchColumns` ne restreint que les critères globaux ; un `colonne:` explicite peut viser n'importe quelle colonne. Un `colonne:` sans valeur (saisie en cours) est ignoré. Le mot de cellule vide est le libellé `cellEmpty` (`N/A`) ; `searchEmptyAliases` du token `JQT_I18N` peut ajouter des alias (aucun par défaut : `null` et `vide` se cherchent comme texte). Une colonne `lazy` non chargée n'est ni vide ni renseignée : elle ne répond à aucun critère.

**Retour visuel.** Les termes trouvés sont surlignés dans les cellules (CSS Custom Highlight API, sans toucher au DOM : fonctionne aussi avec `jqtCellDef`) ; la couleur se règle avec `--jqt-search-highlight-bg`. Sur un navigateur sans cette API, seul le surlignage disparaît. Pendant une recherche, le compteur affiche `résultats / total` (total = lignes après les slices, avant la recherche). Si la recherche ne trouve rien, le tableau l'indique et propose de l'effacer. Une petite icône prévient quand des colonnes `lazy` non chargées sont ignorées par la recherche.

### `TablePaginationConfig`

```ts
interface TablePaginationConfig {
  enabled?:                boolean;
  pageSize?:               number;
  pageSizeOptions?:        number[];
  pageSizeOptionsGroupBy?: number[];   // Options spécifiques au mode Group by
}
```

### `TableViewConfig`

```ts
interface TableViewConfig {
  enabled?:              boolean;   // Défaut : false  active le bouton View
  enableColumnRemoval?:  boolean;   // Défaut : true   autorise la suppression de colonnes
  enableColumnDragDrop?: boolean;   // Défaut : false  active le réordonnancement drag & drop
}
```

### `TableLabelsConfig`

```ts
interface TableLabelsConfig {
  empty?:   string;   // Défaut : 'Aucune donnée' (ou la valeur i18n injectée)
  loading?: string;   // Défaut : 'Chargement des données...' (ou la valeur i18n injectée)
}
```

### `TableExportConfig<T>`

```ts
interface TableExportConfig<T = any> {
  enabled?:   boolean;                             // Affiche le bouton Export
  filename?:  string;                              // Nom du fichier sans extension (défaut : 'export')
  transform?: (row: T) => Record<string, string>;  // Transforme chaque ligne avant export
}
```

L’export ne porte que sur les **données filtrées** (slice + recherche) et les **colonnes visibles**.
Le fichier est généré avec un BOM UTF-8 pour une compatibilité Excel correcte.

---

## i18n

Tous les labels de l’interface sont personnalisables via un `InjectionToken` :

```ts
import { JQT_I18N } from '@oneteme/jquery-table';

// Dans AppModule ou un provider racine
providers: [
  {
    provide: JQT_I18N,
    useValue: {
      searchPlaceholder: 'Search…',
      emptyState:        'No data',
      loadingState:      'Loading…',
      viewNoneSelected:  'None',
      exportButtonLabel: 'Export',
    },
  },
]
```

Seuls les champs fournis écrasent les défauts français. Voir `JqtI18n` pour la liste complète (20 labels).

---

## Fonctionnalité — Group by

Le regroupement est disponible par défaut pour les colonnes qui possèdent un `header`. Utilisez `groupable: false` pour retirer une colonne du menu Group by ; `groupable: true` reste utile pour une colonne sans `header`.

```ts
columns: [
  { key: 'team',   header: 'Équipe' },
  { key: 'status', header: 'Statut' },
  { key: 'name',   header: 'Nom', groupable: false },
],
view:       { enabled: true },
pagination: {
  enabled: true,
  pageSizeOptionsGroupBy: [5, 10, 25],
},
```

Comportements inclus :
- Les groupes portent la valeur **affichée** de la colonne (`value`), jamais sa valeur de tri (`sortValue`) ; les lignes sans valeur forment un groupe « (vide) » (`i18n.groupEmpty`)
- Ordre des groupes cohérent avec le tri des colonnes : insensible à la casse et aux accents, numérique (`lot 2` avant `lot 10`)
- Regroupement calculé en un passage, mis en cache tant que les lignes ne changent pas ; les lignes d'un groupe ne sont triées qu'à son ouverture
- Groupes pliables/dépliables individuellement
- Pagination indépendante par groupe
- Tri des entêtes de groupe (asc / desc)
- Scroll automatique vers l'entête du groupe actif

---

## Fonctionnalité — Slice panel

Le slice panel est un panneau latéral de filtres catégoriels.

### Slices statiques (catégories prédéfinies)

```ts
slices: [
  {
    title:     'Statut',
    icon:      'circle',
    columnKey: 'status',
    categories: [
      { key: 'active',   label: 'Actif',   filter: r => r.status === 'active' },
      { key: 'inactive', label: 'Inactif', filter: r => r.status === 'inactive' },
    ],
  },
  {
    title:       'Priorité',
    columnKey:   'priority',
    multiSelect: true,
    bucket:      r => r.priority,   // Regroupe les valeurs continues en tranches
  },
],
```

### Slices dynamiques (depuis le menu View)

Les colonnes qui possèdent un `header` sont disponibles par défaut comme slices dynamiques depuis le menu View. Utilisez `sliceable: false` pour retirer une colonne ; `sliceable: true` reste utile pour une colonne sans `header`.

```ts
columns: [
  { key: 'team', header: 'Équipe' },
  { key: 'reference', header: 'Référence', sliceable: false },
],
view: { enabled: true },
```

### `SliceConfig<T>`

```ts
interface SliceConfig<T = any> {
  title?:       string;
  /** Icône Material affichée dans le titre du slice (ex: 'schedule', 'dns'). */
  icon?:        string;
  columnKey?:   string;
  multiSelect?: boolean;     // Défaut : false — true = sélection multiple simultanée
  /**
   * Masqué par défaut dans le panneau.
   * Disponible via le menu "Ajouter un filtre" (Slice by).
   * Par défaut : false.
   */
  hidden?:      boolean;
  /**
   * Transforme chaque valeur de ligne en label de tranche.
   * Utilisé en mode colonne pour des valeurs continues (durées, montants, scores…).
   * Ignoré si `categories` est défini.
   * Exemple : bucket: r => r.amount < 100 ? '< 100 €' : '≥ 100 €'
   */
  bucket?:      (row: T) => string;
  categories?:  SliceCategory<T>[];
}

interface SliceCategory<T = any> {
  key:     string;
  label:   string;
  /** Optionnel pour les graphiques — le parent écoute (activeKeysChange) à la place. */
  filter?: (row: T) => boolean;
}
```

---

## Fonctionnalité — lazy columns

Une colonne `lazy: true` est absente de la requête de base : elle réduit la réponse du premier rendu et n'est demandée que si l'utilisateur l'affiche. Elle est donc **forcément optionnelle** : `optional: true` est implicite (inutile de l'écrire) et `optional: false` lève une erreur explicite, car la colonne serait demandée dès le premier rendu, soit une requête de plus pour rien. Le type refuse aussi cette combinaison à la compilation.

### Avec `lazyLoader` (le plus simple)

`[data]` reste la requête de base de l'application. Le chargeur de la config est appelé à l'activation d'une colonne lazy et retourne les **lignes complètes** (colonnes de base + colonnes lazy demandées) :

```ts
config: TableProvider<Country> = {
  columns: [
    col('code', 'Code'),
    col('name', 'Pays'),
    col('capital',  'Capitale', { lazy: true }),
    col('currency', 'Devise',   { lazy: true }),
  ],
  // colonnes lazy demandées (cumul) : ['capital'], puis ['capital', 'currency']
  lazyLoader: columns => this.api.fetchCountries(columns),   // Observable<Country[]>
};
```

```html
<jquery-table [config]="config" [data]="countries"></jquery-table>
```

La table appelle `lazyLoader`, affiche le skeleton, remplace ses lignes par la réponse, gère l'erreur et le bouton « Réessayer » (sans `[lazyError]`), et annule l'appel en cours si une nouvelle demande arrive.

- Un nouveau `[data]` (rafraîchissement de l'application) l'emporte sur les lignes du chargeur : si des colonnes lazy ont déjà été demandées, la table rappelle `lazyLoader` avec ce cumul (le skeleton réapparaît le temps de la requête). Pour une page rafraîchie en continu, préférer le mode événement ci-dessous afin d'éviter cette seconde requête.
- Rien n'est appelé tant que le tableau n'a aucune ligne.

### Avec l'événement `lazyColumnsRequested` (l'application garde la main)

Sans `lazyLoader`, la table émet `(lazyColumnsRequested)` ; l'application **relance sa requête complète en incluant ces colonnes** et repasse les nouvelles `data`. Tant qu'elles ne sont pas arrivées, la colonne affiche un skeleton ; à leur arrivée, elles remplacent les anciennes lignes.

```ts
config: TableProvider<Session> = {
  columns: [
    col('name', 'Nom'),
    col('address', 'Adresse', { lazy: true }),
    col('status',  'Statut',  { lazy: true }),
  ],
};
```

```html
<jquery-table [config]="config" [data]="rows" [lazyError]="lazyFailed" (lazyColumnsRequested)="onLazyColumns($event)"></jquery-table>
```

```ts
onLazyColumns(columns: string[]) {          // ex. ['address'], puis ['address', 'status']
  this.lazyFailed = false;
  this.api.fetchRows(columns).subscribe({    // même requête que la base + ces colonnes
    next: rows => this.rows = rows,
    error: () => this.lazyFailed = true,
  });
}
```

- `lazyColumnsRequested` émet **toutes** les colonnes lazy demandées depuis le début (cumul) : la requête complète peut être reconstruite à partir de cette seule liste, y compris lors d'un rafraîchissement périodique.
- Les colonnes `lazy: true` apparaissent dans Organizer > Champs sans être demandées ; l'événement part à l'activation (ou si la colonne sert de Group by / Slice by, y compris `defaultGroupBy`, une préférence restaurée ou un snapshot). Plusieurs colonnes activées dans le même tick partent dans un seul événement.
- Rien n'est émis tant que le tableau n'a aucune ligne : la première réponse de l'application ne doit pas être prise pour celle qui contient les colonnes.
- Les nouvelles `data` (changement de `[data]` ou `[dataSource]`) marquent toutes les colonnes demandées comme prêtes. Les données fournies ensuite (rafraîchissement, changement de `config`) doivent donc déjà contenir les colonnes demandées : la table ne les redemande pas.
- Pour garder le tableau visible pendant la requête, ne pas passer `isLoading` à `true` : seul le skeleton de la colonne apparaît. Annuler la requête précédente (`switchMap`) évite qu'une réponse périmée soit prise pour la bonne.
- En cas d'échec, passer `[lazyError]` à `true` : les colonnes en attente affichent « Réessayer » (cellule, ou en-tête de groupe si la colonne sert de Group by). Le clic réémet `lazyColumnsRequested` ; repasser `lazyError` à `false` au nouvel essai.
- Sans `lazyLoader` ni écouteur, une colonne lazy activée resterait en skeleton : en développement, la table l'indique par un avertissement dans la console.

### Rechargement de page : éviter la double requête

Les préférences enregistrées peuvent restaurer une colonne lazy (colonne affichée, Group by, Slice by...). L'application envoie alors sa requête de base **avant** que la table n'ait lu ces préférences, et la table réclame la colonne juste après : deux requêtes. Pour n'en faire qu'une, l'application interroge d'abord les préférences avec `getInitialLazyColumns(config)`, inclut ces colonnes dans sa première requête et les déclare dans `config.initialLazyColumns` :

```ts
const lazy = getInitialLazyColumns(baseConfig);            // ex. ['details'] si l'utilisateur l'avait affichée
this.api.fetch(lazy).subscribe(rows => {
  this.config = { ...baseConfig, initialLazyColumns: lazy };
  this.rows = rows;                                         // contient déjà les colonnes de `lazy`
});
```

- `getInitialLazyColumns` lit le même `localStorage` que la table (`tableId` explicite ou déduit des colonnes, préférences activées par défaut) et retourne, dans l'ordre d'usage, les colonnes lazy affichées, en Group by, en Slice by (dynamique ou slice statique visible).
- Les colonnes de `initialLazyColumns` sont considérées comme chargées : aucun événement `lazyColumnsRequested` ni appel à `lazyLoader` au premier rendu, et elles restent dans le cumul émis par la suite.
- Une colonne utilisée mais absente de `initialLazyColumns` est demandée normalement ; sans cette option, le comportement est inchangé.
- Une fois reçue, la colonne se comporte comme une colonne ordinaire : tri, recherche, Group by, Slice by, `value`, `sortValue`, `searchValue`, `jqtCellDef` et export CSV. L'export n'écrit jamais d'état de chargement ou d'erreur (cellule vide).

---

## Fonctionnalité — Cellules personnalisées (`jqtCellDef`)

```html
<jquery-table [config]="table">

  <ng-template jqtCellDef="status" let-row>
    <span [class]="'badge badge-' + row.status">{{ row.status }}</span>
  </ng-template>

  <ng-template jqtCellDef="actions" let-row let-index="index">
    <button (click)="edit(row)">Éditer</button>
  </ng-template>

</jquery-table>
```

Contexte du template :
- `$implicit`  la ligne brute (`T`)
- `index`  index global de la ligne
- `value`  valeur affichée de la cellule ; seul moyen de lire la valeur d'une colonne `lazy`, absente de la ligne brute (`let-value="value"`). Pour une colonne lazy, le template n'est rendu qu'une fois la valeur chargée : le skeleton et le bouton d'erreur sont gérés par le tableau.

---

## Fonctionnalité — Clic sur ligne

```html
<jquery-table [config]="table" (rowSelected)="onRow($event)"></jquery-table>
```

La ligne brute `T` est émise via l'Output `(rowSelected)`. Pour appliquer une classe conditionnelle aux lignes, utiliser `rowClass` dans `config` :

```ts
config: TableProvider<Row> = {
  rowClass: (row) => row.status === 'error' ? 'row-error' : '',
};
```

---

## Usage standalone — `SlicePanelComponent`

`SlicePanelComponent` est exporté et utilisable indépendamment du tableau, par exemple pour filtrer les données d'un graphique :

```html
<slice-panel
  [sliceConfigs]="slices"
  [columns]="columns"
  [data]="rows"
  [showCounts]="true"
  (filterChange)="applyFilter($event)"
></slice-panel>
```

### Inputs `SlicePanelComponent`

| Propriété | Type | Description |
|-----------|------|-------------|
| `sliceConfigs` | `SliceConfig<T>[]` | Configurations des slices |
| `columns` | `SliceColumnDef<T>[]` | Définitions des colonnes pour la résolution des valeurs |
| `data` | `T[]` | Données source |
| `lazyStatus` | `Map<string, 'idle'\|'loading'\|'loaded'\|'error'>` | État par colonne lazy (leurs valeurs sont lues dans les lignes de `data`) |
| `showToggle` | `boolean` | Affiche le bouton collapse du panel (défaut : `true`) |
| `showCounts` | `boolean` | Affiche le nombre de lignes par catégorie (défaut : `true`) |
| `collapsedByDefault` | `boolean` | Les slices démarrent repliés (défaut : `false`) |
| `alwaysShow` | `boolean` | Affiche le panel même si vide (défaut : `false`) |

### Outputs `SlicePanelComponent`

| Événement | Payload | Description |
|-----------|---------|-------------|
| `filterChange` | `(row: T) => boolean` | Prédicat de filtre à appliquer |
| `activeKeysChange` | `string[][]` | Clés actives par slice |
| `dynamicSliceKeysChange` | `string[]` | Clés des slices dynamiques actives |
| `collapsedChange` | `boolean` | État replié/déplié du panneau (true = replié) |

---

## Personnalisation visuelle — CSS variables

```scss
jquery-table {
  /* Texte */
  --jqt-title-color:       #1f2937;
  --jqt-text-color:        #111827;
  --jqt-text-secondary:    #6b7280;
  --jqt-text-muted:        #9ca3af;

  /* Surfaces */
  --jqt-surface-color:     #ffffff;
  --jqt-surface-alt-color: #f9fafb;
  --jqt-row-hover-bg:      #f3f4f6;

  /* Bordures */
  --jqt-border-color:      #e5e7eb;

  /* Group by */
  --jqt-group-bg:          #eef2f7;
  --jqt-group-bg-hover:    #e4ecf4;
  --jqt-group-accent:      #94a3b8;
  --jqt-group-border:      #d1d9e4;

  /* Accent & danger */
  --jqt-primary-color:     #1d4ed8;
  --jqt-search-highlight-bg: rgba(250, 204, 21, 0.32);  /* surlignage des termes recherchés */
  --jqt-danger-color:      #dc2626;

  /* Header / footer */
  --jqt-header-bg:             #f5f5f5;
  --jqt-header-text-color:     #374151;
  --jqt-header-height:         56px;
  --jqt-header-cell-padding-y: 0px;
  --jqt-footer-bg:             #f5f5f5;
  --jqt-footer-text-color:     #374151;
  --jqt-footer-icon-color:     #374151;
  --jqt-footer-height:         56px;

  /* Contrôles de la toolbar */
  --jqt-toolbar-control-height: 34px;

  /* Panneau de slices */
  --jqt-slice-panel-min-width:         155px;
  --jqt-slice-panel-max-width:         190px;
  --jqt-slice-header-height:           34px;
  --jqt-slice-header-margin-bottom:    8px;
  --jqt-slice-body-padding:            4px 10px 10px;
  --jqt-slice-section-title-font-size: 14px;
  --jqt-slice-item-font-size:          13px;
  --jqt-slice-item-min-height:         30px;
  --jqt-slice-item-padding:            5px 10px 5px 16px;

  /* Bouton Organizer */
  --jqt-organizer-button-height:          34px;
  --jqt-organizer-button-width:           34px;
  --jqt-organizer-button-min-width:       34px;
  --jqt-organizer-button-radius:          8px;
  --jqt-organizer-button-border-color:    #e0e0e0;
  --jqt-organizer-button-background:      #ffffff;
  --jqt-organizer-button-hover-border-color: #9e9e9e;
  --jqt-organizer-button-hover-background:   #ffffff;
  --jqt-organizer-button-icon-color:      #000000;
}
```

Le bouton Organizer intégré peut aussi être configuré via `TableProvider` :

```ts
const table: TableProvider<Row> = {
  organizer: {
    buttonLabel: 'Vue',
    buttonIcon: 'tune',
    showButtonIcon: true,
    hideMenuValues: false,
  },
};
```

Les variables CSS sont héritées par le tableau, son panneau de slices et son Organizer. Elles permettent notamment de réduire le header/footer, d'ajuster la largeur et la densité des filtres, et de modifier le bouton sans cibler les classes internes Angular Material.

**Structure du DOM.** L'en-tête est rendu dans sa propre `<table>` (`.table-head-viewport`), hors du conteneur de scroll `.table-body-scroll` : la scrollbar verticale ne recouvre donc plus l'en-tête. Les deux tables partagent les mêmes `<col>` pour garder les colonnes alignées, et le défilement horizontal de l'en-tête suit celui du body (transform, voir « Synchronisation du défilement »). Les sélecteurs `th.mat-mdc-header-cell` / `.mat-mdc-header-row` restent valides ; seuls ceux qui supposaient l'en-tête à l'intérieur de `.table-body-scroll` sont à adapter.

---

## Utilitaires exportés

```ts
import { normalizeCellValue, humanizeKey, getFrenchPaginatorIntl } from '@oneteme/jquery-table';
```

| Fonction | Description |
|----------|-------------|
| `normalizeCellValue(value)` | Convertit n'importe quelle valeur de cellule en string affichable (gère `null`, `Date`, `Array`, objet `{label}` / `{name}`) |
| `humanizeKey(key)` | Transforme `camelCase` / `snake_case` en label lisible (`createdAt` → `"Created at"`) |
| `col(key, header, overrides?)` | Raccourci pour créer un `TableColumnProvider` en une ligne |
| `getFrenchPaginatorIntl()` | Retourne un `MatPaginatorIntl` avec les labels en français |

> **`normalizeCellValue`** utilise la locale navigateur (et non fr-FR) pour les dates.

---

---

## Fonctionnalité — Préférences (`TablePreferencesConfig`)

Ajoute un sous-menu **Préférences** dans le menu View permettant :
- **Mode édition** : redimensionner les colonnes (poignée de 10 px sur le bord droit, largeur affichée en direct ; double-clic : ajuster au contenu ; Alt + double-clic : réinitialiser ; au clavier, ←/→ ±10 px, Maj ±40 px, Entrée = ajuster, Début = réinitialiser) et les réordonner à la souris (glisser l'en-tête entier, pastille d'aperçu et trait d'insertion sur le bord de dépôt) ou au clavier (← / → sur la poignée de déplacement). Une barre « Mode édition » remplace la barre d'outils avec **Annuler** (restaure l'ordre et les largeurs d'avant l'édition) et **Terminer** (conserve les changements) ; Échap annule le geste en cours (resize/drag), sinon annule l'édition. Les lignes restent rendues à l'identique, estompées et inertes. L'épinglage est indisponible pendant l'édition : les colonnes épinglées sont libérées à l'entrée (et rétablies par **Annuler**). Nouvelle clé i18n : `preferencesEditCancel`.
- **Enregistrer** : persiste la configuration dans le `localStorage` (colonnes visibles, ordre, largeurs, tri, group by, filtres slice, nombre de lignes par page et par groupe)
- **Effacer** : supprime la configuration sauvegardée

```ts
preferences: {
  enabled: true,
  tableId: 'my-table',   // Clé localStorage unique — stable entre rechargements
}
```

```ts
interface TablePreferencesConfig {
  /** Active la fonctionnalité. Par défaut : true. */
  enabled?: boolean;
  /**
   * Identifiant unique du tableau, utilisé comme clé localStorage.
   * Si absent, dérivé automatiquement des clés de colonnes.
   */
  tableId?: string;
}
```

La configuration est persistée sous la clé `jqt_prefs_<tableId>` et restaurée automatiquement au chargement suivant.

Le nombre de lignes (`pageSize` en mode normal, `groupPageSize` en mode Group by, `0` = tout afficher) est restauré uniquement s'il figure encore dans `pagination.pageSizeOptions` / `pageSizeOptionsGroupBy` ; sinon la valeur de la config est conservée. L'index de page n'est pas sauvegardé.

---

## Fonctionnalité — Épinglage de colonnes (`TablePinningConfig`)

Activée par défaut. Un bouton punaise (`push_pin`) est placé à gauche du titre de chaque en-tête (le tri reste à droite). Pour la désactiver : `pinning: { enabled: false }`.

- Le bouton n'apparaît que lorsque le tableau défile horizontalement (débordement de largeur, mesuré en continu).
- Si la colonne possède une icône, le bouton la recouvre au survol de l'en-tête.
- Plusieurs colonnes peuvent être épinglées (3 au maximum par défaut, `maxColumns`). Elles sont placées en tête, dans l'ordre d'épinglage, et restent visibles lors du défilement horizontal, au-dessus des autres en-têtes et cellules. Une fois la limite atteinte, les boutons des autres colonnes sont désactivés.
- Un second clic sur la punaise d'une colonne épinglée la désépingle et la remet à sa position d'origine parmi les colonnes non épinglées (mémorisée au moment de l'épinglage).
- Si une colonne épinglée est masquée, son épingle est retirée.
- Les épingles sont sauvegardées avec les préférences (`pinnedColumns`, plus `pinnedColumn` = première colonne épinglée, lu seul pour les préférences enregistrées avant l'épinglage multiple) lorsque `preferences` est activé et que l'utilisateur enregistre. Les positions d'origine sont sauvegardées aussi (`pinnedOriginalIndexes`) : après rechargement, le désépinglage remet la colonne à sa place. Pour une préférence enregistrée sans ces positions, la colonne reprend sa place selon l'ordre de `columns`.
- Le mode édition libère les épingles à l'entrée ; **Annuler** les rétablit.
- Techniquement, chaque cellule du body est `sticky` avec un `left` égal à la largeur cumulée des colonnes épinglées qui la précèdent (mesurée et publiée sur `.table-frame` via `--jqt-pin-<rang>`) ; en-tête, voir « Synchronisation du défilement » ci-dessous.

```ts
interface TablePinningConfig {
  /** Affiche le bouton d'épinglage dans chaque en-tête (visible seulement si le tableau défile horizontalement). Par défaut : true. */
  enabled?: boolean;
  /** Nombre maximal de colonnes épinglées simultanément. Par défaut : 3. */
  maxColumns?: number;
}
```

### Synchronisation du défilement et ombres d'indication

- L'en-tête n'est plus synchronisé par copie de `scrollLeft` : le handler de scroll du body publie `--jqt-scroll-x` et la table d'en-tête est translatée de `-scrollLeft` (`transform`, sans layout, dans le même frame). Les en-têtes épinglés compensent par `+scrollLeft` pour rester fixes à l'écran. Un défilement de l'en-tête provoqué par le focus clavier est reporté sur le body.
- Une ombre légère (`.scroll-shadow-left` / `.scroll-shadow-right`) apparaît sur le bord droit tant qu'il reste des colonnes cachées, et à gauche après un défilement ; le bord gauche suit la limite des colonnes épinglées. Couleur personnalisable via `--jqt-scroll-shadow-color`.

### Largeur minimale commune (`columnMinWidth`)

`columnMinWidth` (en px, au niveau du `TableProvider`) s'applique aux colonnes qui n'ont ni `minWidth` ni `width` explicite. Le `minWidth` d'une colonne reste prioritaire. Aucune valeur par défaut : sans cette option, ces colonnes peuvent être réduites à 0 px quand le tableau est plein.

```ts
columnMinWidth: 120
```

Limite : une colonne dont la `width` est un pourcentage (ex. `'15%'`) ne peut pas recevoir de minimum, car les cellules utilisent `table-layout: fixed`. Pour un minimum garanti, utiliser une `width` en px ou un `minWidth`.

---

## Build

```bash
ng build @oneteme/jquery-table
```

## Publishing

```bash
cd dist/oneteme/jquery-table
npm publish
```
