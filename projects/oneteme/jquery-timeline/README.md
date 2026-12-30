# @oneteme/jquery-timeline

Timeline Angular déclarative basée sur [vis-timeline](https://visjs.github.io/vis-timeline/), intégrée à l'écosystème `@oneteme/jquery-*` :

- **mapping déclaratif** des lignes de données en items (`field('clé')` ou fonction), comme dans les autres libs ;
- **groupes (lanes) hiérarchiques** déclarés à plat via `parent` ;
- **barre de recherche** dans la même toolbar que `jquery-table` ;
- **Organizer** optionnel (`@oneteme/jquery-organizer`) : champs, regroupement dynamique, filtres (panneau « Filtrer par »), plein écran, export CSV, préférences ;
- **items « en cours »**, barres de temps personnalisées, **windowing** pour les grands volumes ;
- **thème par défaut** surchargeable par variables CSS `--jqt-timeline-*` (qui retombent sur les `--jqt-*` partagés avec `jquery-table`) ;
- textes localisables via le token `JQTL_I18N`.

## Installation

```bash
npm install @oneteme/jquery-core @oneteme/jquery-organizer @oneteme/jquery-timeline vis-timeline vis-data
```

Avec Angular 16 à 20 (versions 0.1.x), en remplaçant `18` par votre majeure Angular : `npm install @oneteme/jquery-timeline@ng16 @angular/material@18 @angular/cdk@18 vis-timeline@7 vis-data@7`.

| Peer dependency | Version |
| --- | --- |
| `@angular/common`, `@angular/core` | `>=16.1.0 <21.0.0` |
| `@angular/material`, `@angular/cdk` | `^16.1.0` à `^20.0.0` |
| `vis-timeline` | `^7.7.3 \|\| ^8.0.0` |
| `vis-data` | `^7.1.9 \|\| ^8.0.0` |
| `@oneteme/jquery-core` | `^0.1.0` |
| `@oneteme/jquery-organizer` | `^0.1.0` |

> `vis-timeline` 7.x s'utilise avec `vis-data` 7.x, `vis-timeline` 8.x avec `vis-data` 8.x (exigence de vis-timeline 8).
> Les tests et le build tournent sur `vis-timeline` 7.7.4. La version 8.x avait été validée (8.5.6) avant l'ajout de « Empiler » et du squelette de chargement ; elle n'a pas été revérifiée depuis.

Aucune feuille de style à déclarer : le thème par défaut **et** le CSS de `vis-timeline` sont embarqués par le composant.

## Utilisation rapide

```ts
import { Component } from '@angular/core';
import { field } from '@oneteme/jquery-core';
import { TimelineComponent, TimelineItemEvent, TimelineProvider, httpStatusClass } from '@oneteme/jquery-timeline';

interface Task { id: number; label: string; start: Date; end: Date | null; lane: string; kind: string; status?: number; }

@Component({
  standalone: true,
  imports: [TimelineComponent],
  template: `<jquery-timeline [config]="config" [data]="tasks" (itemClick)="onItem($event)"></jquery-timeline>`,
})
export class DemoComponent {
  tasks: Task[] = [];

  config: TimelineProvider<Task> = {
    height: '360px',
    item: {
      id: field('id'),
      start: field('start'),
      end: field('end'),
      content: field('label'),
      group: field('lane'),
      className: t => httpStatusClass(t.status),
    },
    groups: [
      { id: 'pipeline', content: 'Pipeline' },
      { id: 'ci', content: 'CI', parent: 'pipeline' },
    ],
    inProgress: { enabled: true },
    search: { enabled: true, searchFields: ['label', 'lane'] },
    legend: { type: field('kind') },
    organizer: { enabled: true },
    export: { enabled: true, filename: 'timeline.csv' },
    preferences: { enabled: true, id: 'ci-timeline' },
  };

  onItem(e: TimelineItemEvent<Task>) { console.log(e.row); }
}
```

La **configuration** (`config`) est séparée des **données** (`data`) : remplacer `data` met à jour le DataSet par différence et conserve la plage visible.
Créez un nouvel objet `config` pour que les changements de configuration soient pris en compte (composant `OnPush`).

## API — `TimelineComponent<T>`

### Inputs

| Input | Type | Description |
| --- | --- | --- |
| `config` | `TimelineProvider<T>` | Configuration (obligatoire ; peut arriver plus tard si `loading` est vrai). |
| `data` | `T[] \| null \| undefined` | Lignes sources. `null` / `undefined` : pas encore chargées (squelette, aucun message « vide »). |
| `loading` | `boolean` | Données en cours de chargement : affiche le squelette. |

### Outputs

| Output | Type | Description |
| --- | --- | --- |
| `itemClick` / `itemDoubleClick` | `TimelineItemEvent<T>` | `{ id, row, event }` ; `row` est la ligne source. |
| `rangeChange` | `TimelineRangeEvent` | `{ start, end, byUser }` à la fin d'un déplacement ou zoom. |
| `searchChange` | `string` | Requête appliquée (après debounce). |
| `filtersChange` | `Record<string, string[]>` | Valeurs sélectionnées dans « Filtrer par », par clé de filtre. |
| `groupByChange` | `string \| null` | Regroupement actif de l'Organizer. |
| `stackedChange` | `boolean` | État de l'option « Empiler ». |
| `timelineReady` | `Timeline` | Instance vis-timeline native (`setWindow`, `focus`, ...). |

### Méthodes publiques

`setGroupBy(key \| null)`, `setStacked(boolean)`, `clearSearch()`, `exportCsv()`, `savePreferences()`, `clearPreferences()`, `toggleFullscreen()`, `scrollToTop()`, `scrollToBottom()`, `fit()` (cadre tous les items affichés), `refresh()` (recalcule depuis `data` et `config`).

## API — `TimelineProvider<T>`

| Propriété | Description |
| --- | --- |
| `item` | Mapping des items (voir ci-dessous). **Obligatoire.** |
| `groups` | Lanes : `{ id, content, parent?, ... }`. `parent` construit la hiérarchie ; un parent inconnu rend le groupe racine. |
| `inProgress` | `{ enabled, end?, className?, refreshMs? }` : un item sans `end` devient une plage courant jusqu'à `end` (défaut : maintenant), classe `in-progress`. `refreshMs` (≥ 1000 recommandé) fait grandir les barres en cours ; inactif si `end` est une date fixe. |
| `customTimes` | `[{ id, time, title? }]` : barres verticales. |
| `windowing` | `{ enabled?, threshold?, padding? }` : défaut 50 items, marge de 25 % de la plage de chaque côté. Au-delà du seuil, seuls les items de la plage visible (et les items sélectionnés) sont confiés à vis-timeline ; ils sont rechargés pendant le déplacement de la plage. |
| `fitOnDataChange` | `true` : recadre la vue sur tous les items à chaque nouveau jeu de `data` (défaut : cadrage au premier chargement seulement). |
| `search` / `legend` / `organizer` / `export` / `preferences` | Voir ci-dessous. |
| `options` | `TimelineOptions` vis-timeline, fusionnées sur les défauts de la lib (`cluster`, `xss`, `zoomMin`, `locale`...). Une option retirée d'une config à l'autre est réinitialisée : la timeline est alors recréée en conservant la plage visible. |
| `height` | Hauteur CSS (`'400px'`). Défaut : hauteur du contenu. |
| `labels` | `{ loading?, empty?, noResults? }` : messages propres à cette timeline (prioritaires sur `JQTL_I18N`). |

### `config.item` — `TimelineItemProvider<T>`

Chaque propriété est un `DataProvider` du core : `field('clé')` ou `(row, index) => valeur`.

| Propriété | Description |
| --- | --- |
| `id` | Identifiant unique (défaut : index de la ligne, instable si l'ordre des données change : fournissez un id stable). Les doublons sont écartés (dernière ligne conservée) et signalés en mode dev. |
| `start` | Début (obligatoire) : `Date`, timestamp ou chaîne. |
| `end` | Fin. `null` / absente : point, ou « en cours » si `inProgress` est activé. |
| `content` | Contenu de l'item (obligatoire). |
| `title` | Tooltip. |
| `group` | Identifiant de la lane. |
| `type` | Type vis-timeline : `box`, `point`, `range`, `background`. |
| `className`, `style` | Classe / style inline. |

> `content` et `title` acceptent du HTML. vis-timeline le filtre par défaut (option `xss`) : pour des données non fiables, ne désactivez pas ce filtre (`options.xss.disabled`).

### Recherche — `TimelineSearchConfig<T>`

```ts
search: { enabled: true, searchFields: ['label', t => t.owner?.name], debounceMs: 200, hideEmptyGroups: true }
```

`searchFields` accepte des clés de la ligne ou des fonctions ; par défaut la recherche porte sur le `content` et le `title` des items (balises HTML ignorées, entités décodées).
La requête peut contenir plusieurs termes : **tous** doivent être trouvés (dans n'importe quel champ), sans tenir compte de la casse ni des accents.
Pendant une recherche, les lanes sans résultat sont masquées (`hideEmptyGroups: false` pour les conserver). `initialQuery` applique une requête au chargement.

### Type — `TimelineLegendConfig<T>`

```ts
legend: {
  type: field('kind'),
  entries: [{ key: 'build', label: 'Build' }, { key: 'job', label: 'Jobs' }],
}
```

`legend` définit le filtre **« Type »** du panneau « Filtrer par ». `entries` fixe libellés et ordre ; les types non listés sont détectés dans les données.
`key` (défaut `type`), `label` et `icon` personnalisent le filtre. Une ligne sans type n'est jamais écartée par ce filtre. Le filtre « Type » passe en premier, sauf si `organizer.filters` contient une entrée de même clé : il prend alors sa position.

### Organizer — `TimelineOrganizerConfig<T>`

Nécessite `@oneteme/jquery-organizer`. Le bouton de la toolbar propose :

- **Champs** (`fields`) : sélection unique (un seul champ actif à la fois, comme un tableau). Le champ actif remplace le libellé de l'item (`target: 'label'` ou `'both'`) et/ou s'ajoute au tooltip (`'tooltip'` ou `'both'`). Si la valeur est vide pour une ligne, le contenu d'origine de l'item (icône, libellé) est conservé ;
- **Grouper par** (`groupBy`) : regroupement dynamique qui remplace les lanes par celles de la clé choisie ; les items sans valeur vont dans la lane « Non renseigné » (`fallbackLabel`), placée en dernier. `defaultGroupBy` choisit le regroupement initial ; `allowUngroup: false` empêche de le retirer en recliquant dessus. Par défaut les lanes sont triées par libellé croissant ; `sortGroups` permet un autre ordre : il reçoit pour chaque lane `value`, `label`, `row` (première ligne rencontrée dans l'ordre de `data`) et `latestStart` (début le plus récent). Pour trier sur le premier début, triez `data` par début et comparez les `row` ;
- **Empiler** (`showStack: true`, en bas de « Grouper par » quand un regroupement est actif) : coché par défaut (`defaultStacked`), les items d'un même groupe partagent une lane. Décoché, chaque item a sa propre lane, nommée d'après son groupe, et les lanes suivent l'ordre chronologique des débuts (`sortGroups` ne s'applique pas). Avec une hauteur fixe et beaucoup d'items, activez `options.verticalScroll` ;
- **Filtrer par** : choisit quels filtres (Type + `filters`) apparaissent dans le panneau de gauche ;
- **Plein écran** (`fullscreen: false` pour le retirer) ;
- **Exporter** et **Préférences** si `export` / `preferences` sont activés (le bouton est alors affiché même sans `organizer.enabled`).

```ts
organizer: {
  enabled: true,
  fields: [
    { key: 'host', label: 'Serveur', value: t => t.host },                          // champ sélectionné au départ
    { key: 'schema', label: 'Schéma', value: t => t.schema, visible: false },       // 'label' | 'tooltip' | 'both' (défaut)
    // Une valeur peut porter son propre libellé : { label, value } (ex. « Schéma » ou « Nom » selon le type de ligne)
    { key: 'name', label: 'Nom', value: t => (t.schema ? { label: 'Schéma', value: t.schema } : t.name) },
  ],
  groupBy: [
    { key: 'kind', label: 'Type', group: field('kind'), groupLabel: v => KIND_LABELS[String(v)] ?? String(v) },
    { key: 'thread', label: 'Thread', group: t => t.thread, fallbackLabel: 'Sans thread' },
  ],
  defaultGroupBy: undefined,
  filters: [{ key: 'status', label: 'Statut', value: t => t.status, formatLabel: v => `HTTP ${v}` }],
  initialFilters: { type: ['build'] },
  filterPanel: { collapsed: false, showCounts: true },
  hideEmptyGroups: true,
}
```

Le panneau « Filtrer par » (`slice-panel` de jquery-organizer) s'affiche à gauche de la timeline, repliable. Il n'est affiché que si au moins un filtre est coché dans le menu « Filtrer par » : un filtre est coché par `initialFilters`, par les préférences ou manuellement. Replié, il laisse un bouton pour le rouvrir dans la barre d'outils. Les valeurs d'un même filtre sont combinées en **OU**, les filtres entre eux en **ET** ;
« Vide » cible les lignes sans valeur. Un filtre peut être `singleSelect`, `keepEmpty` (les lignes sans valeur restent visibles) ou `hidden` (jamais affiché au chargement, même avec `initialFilters`).
Quand un filtre est actif, les lanes sans item restant sont masquées (`hideEmptyGroups: false` pour les conserver). `initialFilters` présélectionne des valeurs (clé de filtre → valeurs, `'__empty__'` pour « Vide »).

> Les libellés du menu (« Champs », « Grouper par », « Exporter »...) sont ceux de jquery-organizer et ne sont pas localisables via `JQTL_I18N`.

### Export CSV — `TimelineExportConfig<T>`

Exporte les items **affichés** (après filtres et recherche) : CSV UTF-8 avec BOM, séparateur `,`, valeurs échappées.
Colonnes par défaut : `Id`, `Libellé` (HTML retiré ; vide si `content` est un élément HTML), `Début`, `Fin` (heure locale, `YYYY-MM-DD HH:mm:ss.SSS`), `Groupe` (libellé de la lane ; le texte seul s'il est fourni en élément HTML), `Type`.

```ts
export: {
  enabled: true,
  filename: 'taches.csv',
  columns: [{ header: 'Tâche', value: t => t.label }, { header: 'Statut', value: t => t.status }],
}
```

### Préférences — `TimelinePreferencesConfig`

`preferences: { enabled: true, id: 'ci-timeline' }` ajoute « Sauvegarder » et « Réinitialiser » au menu. La vue (valeurs de filtres, filtres affichés, champs visibles, regroupement, « Empiler ») est stockée dans
`localStorage` sous la clé `jqtl_prefs_<id>` et **prime** sur `organizer.initialFilters` / `fields[].visible` / `defaultGroupBy` / `defaultStacked` au chargement. `id` doit être stable et propre à chaque timeline.
L'ancien format (types masqués) est lu : seul le regroupement est conservé.

## Textes — `JQTL_I18N`

```ts
import { JQTL_I18N } from '@oneteme/jquery-timeline';

providers: [{ provide: JQTL_I18N, useValue: { searchPlaceholder: 'Search…', emptyState: 'No data', noResults: 'No result' } }]
```

Clés : `searchPlaceholder`, `searchClear`, `searchCount`, `filtersLabel`, `expandFilterTitle`, `scrollTopTitle`, `scrollBottomTitle`, `filterType`, `groupUnknown`, `loadingState`, `emptyState`, `noResults`, `preferencesSaved`, `preferencesCleared`, `exportId`, `exportLabel`, `exportStart`, `exportEnd`, `exportGroup`, `exportType`.
Seules les clés fournies remplacent les défauts (français). Les libellés d'axe sont gérés par vis-timeline (`options.locale`).

## Personnalisation visuelle

Le thème est scopé sous `jquery-timeline`. Chaque valeur se surcharge via `--jqt-timeline-<nom>` ; à défaut, les couleurs communes retombent sur les variables partagées avec `jquery-table`
(`--jqt-border-color`, `--jqt-primary-color`, `--jqt-surface-color`, `--jqt-text-color`, `--jqt-text-secondary`, `--jqt-text-muted`, `--jqt-danger-color`...) : un thème posé une fois s'applique aux deux libs.

```scss
jquery-timeline {
  --jqt-timeline-item-bg: #0f766e;
  --jqt-timeline-item-border-color: #115e59;
  --jqt-timeline-current-time-color: #dc2626;
  --jqt-timeline-toolbar-control-height: 36px;
}
```

| Famille | Variables `--jqt-timeline-*` |
| --- | --- |
| Surface, texte | `bg`, `text-color`, `text-secondary-color`, `text-muted-color`, `font-size` |
| Bordures, grille | `border-color`, `grid-color`, `border-radius` (6px par défaut) |
| Groupes | `group-label-max-width` (160px par défaut, libellé tronqué au-delà, texte complet au survol) |
| Items | `item-bg`, `item-color`, `item-border-color`, `background-item-bg`, `selected-border-color`, `selected-ring-color` |
| Erreurs, en cours | `error-color`, `warning-color`, `in-progress-stripe` |
| Temps | `custom-time-color`, `current-time-color` |
| Clusters, tooltip | `cluster-bg`, `cluster-border-color`, `cluster-color`, `tooltip-bg`, `tooltip-color` |
| Toolbar | `toolbar-control-height`, `count-bg` |
| Défilement vertical | `scroll-nav-bg` (boutons), `scrollbar-color` |
| Squelette de chargement | `skeleton-color`, `skeleton-shine` |

Classes prêtes à l'emploi pour `item.className` : `.error` (liseré rouge), `.client-error` (liseré orange), `.in-progress` (hachures, ajoutée par `inProgress`).

## Utilitaires exportés

| Fonction | Rôle |
| --- | --- |
| `httpStatusClass(status, classes?)` | `error` (≥ 500), `client-error` (4xx), sinon `''`. |
| `formatTimelineTime(date)` / `formatTimelineRange(start, end?)` | `HH:mm:ss.SSS` / `HH:mm:ss.SSS - HH:mm:ss.SSS (durée)` pour les tooltips. |

Le pipeline interne (mapping, recherche, windowing, export, préférences) n'est pas exposé : seuls le composant, le modèle (`TimelineProvider`...), `JQTL_I18N` et ces deux fonctions font partie de l'API.

## Comportements à connaître

- Le pipeline est : mapping (champs inclus) → filtres → recherche → windowing. Seul le résultat est confié à vis-timeline.
- Avant le premier cadrage, tous les items sont chargés (`fit()` s'appuie sur le DataSet) ; ensuite le windowing s'applique au-delà du seuil. Fournissez `options.start` / `options.end` pour désactiver le cadrage automatique.
- `data` et `config` sont comparés par référence (OnPush) : après une mutation en place, appelez `refresh()`. À l'inverse, recréer `config` à chaque détection de changements relance un recalcul complet.
- Les clics sur un cluster ne sont pas émis par `itemClick` / `itemDoubleClick` (pas de ligne source).
- vis-timeline est créé hors zone Angular : seuls les outputs repassent dans la zone.
- Les regroupements dynamiques génèrent les lanes depuis **toutes** les données ; les lanes sans item sont ensuite masquées pendant une recherche ou quand un filtre est actif.
- Le panneau « Filtrer par » utilise le thème de jquery-organizer : ses variables `--jqt-*` partagées ont une valeur par défaut déclarée par le thème de la timeline (`@property`), un thème posé plus haut les surcharge.
- Le composant observe sa taille (`ResizeObserver`) et se redessine.
- Avec `options.verticalScroll`, des boutons « revenir en haut » / « aller en bas » apparaissent après un défilement de l'utilisateur.
- La copie de visuel (snapshot) n'est pas proposée.
- Un squelette couvre la timeline pendant `loading`, tant que `data` vaut `null` / `undefined`, et jusqu'au premier dessin. Au-delà de 300 lignes, la création, « Empiler », le regroupement et les filtres sont différés d'une image pour qu'il s'affiche avant le calcul : `timelineReady` est alors émis après `ngAfterViewInit`.

## Build et tests

```bash
npm run b6              # build de jquery-timeline
npm run cb6             # build core + organizer + jquery-timeline
npm run test:timeline   # tests karma (ChromeHeadless)
```

Démonstration et référence : routes `/timeline` et `/api/timeline` de l'application de démo (`npm start`).

## Publication

Workflow GitHub `release.yml`, case « publish jquery-timeline library ». Publier d'abord les versions de `jquery-core` et `jquery-organizer` exigées en peer dependencies.
