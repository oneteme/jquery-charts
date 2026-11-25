# @oneteme/jquery-timeline

Timeline Angular déclarative basée sur [vis-timeline](https://visjs.github.io/vis-timeline/), intégrée à l'écosystème `@oneteme/jquery-*` :

- **mapping déclaratif** des lignes de données en items (`field('clé')` ou fonction), comme dans les autres libs ;
- **groupes (lanes) hiérarchiques** déclarés à plat via `parent` ;
- **barre de recherche** dans la même toolbar que `jquery-table` ;
- **légende** : chips cliquables pour masquer / afficher les types d'items ;
- **Organizer** optionnel (`@oneteme/jquery-organizer`) : champs, regroupement dynamique, plein écran, export CSV, préférences ;
- **items « en cours »**, barres de temps personnalisées, **windowing** pour les grands volumes ;
- **thème par défaut** surchargeable par variables CSS `--jqt-timeline-*` (qui retombent sur les `--jqt-*` partagés avec `jquery-table`) ;
- textes localisables via le token `JQTL_I18N`.

## Installation

```bash
npm install @oneteme/jquery-core @oneteme/jquery-organizer @oneteme/jquery-timeline vis-timeline vis-data
```

| Peer dependency | Version |
| --- | --- |
| `@angular/common`, `@angular/core` | `>=16.1.0` |
| `@angular/material`, `@angular/cdk` | `^16.1.0` |
| `vis-timeline` | `^7.7.3 \|\| ^8.0.0` |
| `vis-data` | `^7.1.9 \|\| ^8.0.0` |
| `@oneteme/jquery-core` | `^0.0.40` |
| `@oneteme/jquery-organizer` | `^0.0.13` |

> `vis-timeline` 7.x s'utilise avec `vis-data` 7.x, `vis-timeline` 8.x avec `vis-data` 8.x (exigence de vis-timeline 8).
> La lib est validée (tests et build) sur `vis-timeline` 7.7.4 et 8.5.6.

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
    legend: { enabled: true, type: field('kind'), showCounts: true },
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
| `config` | `TimelineProvider<T>` | Configuration (obligatoire). |
| `data` | `T[] \| null \| undefined` | Lignes sources. `null` / `undefined` : pas encore chargées (aucun message « vide »). |

### Outputs

| Output | Type | Description |
| --- | --- | --- |
| `itemClick` / `itemDoubleClick` | `TimelineItemEvent<T>` | `{ id, row, event }` ; `row` est la ligne source. |
| `rangeChange` | `TimelineRangeEvent` | `{ start, end, byUser }` à la fin d'un déplacement ou zoom. |
| `searchChange` | `string` | Requête appliquée (après debounce). |
| `legendChange` | `string[]` | Types masqués. |
| `groupByChange` | `string \| null` | Regroupement actif de l'Organizer. |
| `timelineReady` | `Timeline` | Instance vis-timeline native (`setWindow`, `focus`, ...). |

### Méthodes publiques

`toggleType(key)`, `setGroupBy(key \| null)`, `clearSearch()`, `exportCsv()`, `savePreferences()`, `clearPreferences()`, `toggleFullscreen()`.

## API — `TimelineProvider<T>`

| Propriété | Description |
| --- | --- |
| `item` | Mapping des items (voir ci-dessous). **Obligatoire.** |
| `groups` | Lanes : `{ id, content, parent?, ... }`. `parent` construit la hiérarchie ; un parent inconnu rend le groupe racine. |
| `inProgress` | `{ enabled, end?, className? }` : un item sans `end` devient une plage courant jusqu'à `end` (défaut : maintenant), classe `in-progress`. |
| `customTimes` | `[{ id, time, title? }]` : barres verticales. |
| `windowing` | `{ enabled?, threshold?, padding? }` : défaut 50 items. Au-delà, seuls les items de la plage visible sont confiés à vis-timeline. |
| `search` / `legend` / `organizer` / `export` / `preferences` | Voir ci-dessous. |
| `options` | `TimelineOptions` vis-timeline, fusionnées sur les défauts de la lib (`cluster`, `xss`, `zoomMin`, `locale`...). |
| `height` | Hauteur CSS (`'400px'`). Défaut : hauteur du contenu. |
| `labels` | `{ empty?, noResults? }` : messages propres à cette timeline (prioritaires sur `JQTL_I18N`). |

### `config.item` — `TimelineItemProvider<T>`

Chaque propriété est un `DataProvider` du core : `field('clé')` ou `(row, index) => valeur`.

| Propriété | Description |
| --- | --- |
| `id` | Identifiant unique (défaut : index de la ligne). |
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

`searchFields` accepte des clés de la ligne ou des fonctions ; par défaut la recherche porte sur le `content` et le `title` des items.
Pendant une recherche, les lanes sans résultat sont masquées (`hideEmptyGroups: false` pour les conserver). `initialQuery` applique une requête au chargement.

### Légende — `TimelineLegendConfig<T>`

```ts
legend: {
  enabled: true,
  type: field('kind'),
  showCounts: true,
  entries: [{ key: 'build', label: 'Build', color: '#3b82f6' }],
  initialHidden: ['job'],
}
```

Une chip par type ; un clic masque / affiche les items du type. Les types non listés dans `entries` sont détectés dans les données. Une ligne sans type n'est jamais filtrée.
`enabled: false` conserve le filtrage par type (Organizer, `initialHidden`, préférences) sans afficher les chips.

### Organizer — `TimelineOrganizerConfig<T>`

Nécessite `@oneteme/jquery-organizer`. Le bouton de la toolbar propose :

- **Champs** : affiche / masque les types de la légende ;
- **Grouper par** : regroupement dynamique (`groupBy`), qui remplace les lanes par celles de la clé choisie ;
- **Plein écran** (`fullscreen: false` pour le retirer) ;
- **Exporter** et **Préférences** si `export` / `preferences` sont activés (le bouton est alors affiché même sans `organizer.enabled`).

```ts
organizer: {
  enabled: true,
  groupBy: [
    { key: 'kind', label: 'Type', group: field('kind'), groupLabel: v => KIND_LABELS[String(v)] ?? String(v) },
    { key: 'status', label: 'Statut', group: t => (t.status ? String(t.status) : 'OK') },
  ],
  defaultGroupBy: undefined,
}
```

> Les libellés du menu (« Champs », « Grouper par », « Exporter »...) sont ceux de jquery-organizer et ne sont pas localisables via `JQTL_I18N`.

### Export CSV — `TimelineExportConfig<T>`

Exporte les items **affichés** (après légende et recherche) : CSV UTF-8 avec BOM, séparateur `,`, valeurs échappées.
Colonnes par défaut : `Id`, `Libellé` (HTML retiré), `Début`, `Fin` (ISO 8601), `Groupe` (libellé de la lane), `Type`.

```ts
export: {
  enabled: true,
  filename: 'taches.csv',
  columns: [{ header: 'Tâche', value: t => t.label }, { header: 'Statut', value: t => t.status }],
}
```

### Préférences — `TimelinePreferencesConfig`

`preferences: { enabled: true, id: 'ci-timeline' }` ajoute « Sauvegarder » et « Réinitialiser » au menu. La vue (types masqués, regroupement) est stockée dans
`localStorage` sous la clé `jqtl_prefs_<id>` et **prime** sur `legend.initialHidden` / `organizer.defaultGroupBy` au chargement. `id` doit être stable et propre à chaque timeline.

## Textes — `JQTL_I18N`

```ts
import { JQTL_I18N } from '@oneteme/jquery-timeline';

providers: [{ provide: JQTL_I18N, useValue: { searchPlaceholder: 'Search…', emptyState: 'No data', noResults: 'No result' } }]
```

Clés : `searchPlaceholder`, `searchClear`, `legendLabel`, `emptyState`, `noResults`, `preferencesSaved`, `preferencesCleared`, `exportId`, `exportLabel`, `exportStart`, `exportEnd`, `exportGroup`, `exportType`.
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
| Bordures, grille | `border-color`, `grid-color` |
| Items | `item-bg`, `item-color`, `item-border-color`, `background-item-bg`, `selected-border-color`, `selected-ring-color` |
| Erreurs, en cours | `error-color`, `warning-color`, `in-progress-stripe` |
| Temps | `custom-time-color`, `current-time-color` |
| Clusters, tooltip | `cluster-bg`, `cluster-border-color`, `cluster-color`, `tooltip-bg`, `tooltip-color` |
| Toolbar, légende | `toolbar-control-height`, `count-bg`, `chip-color`, `primary-color` |

Classes prêtes à l'emploi pour `item.className` : `.error` (liseré rouge), `.client-error` (liseré orange), `.in-progress` (hachures, ajoutée par `inProgress`).

## Utilitaires exportés

| Fonction | Rôle |
| --- | --- |
| `httpStatusClass(status, classes?)` | `error` (≥ 500), `client-error` (4xx), sinon `''`. |
| `formatTimelineTime(date)` / `formatTimelineRange(start, end?)` | `HH:mm:ss.SSS` / `HH:mm:ss.SSS - HH:mm:ss.SSS (durée)` pour les tooltips. |
| `mapTimelineItems`, `buildTimelineGroups`, `buildGroupsFromItems` | Mapping lignes → items, définitions → groupes, regroupement dynamique. |
| `filterItemsByQuery`, `filterItemsByRange`, `filterItemsByLegend`, `buildLegendChips` | Étapes du pipeline (légende → recherche → windowing). |
| `buildTimelineCsv`, `downloadCsv`, `escapeCsv` | Export CSV. |
| `TimelinePreferencesManager` | Persistance `localStorage` (`load`, `save`, `clear`, `hasSaved`). |

## Comportements à connaître

- Le pipeline est : `mapTimelineItems` → légende → recherche → windowing. Seul le résultat est confié à vis-timeline.
- Avant le premier cadrage, tous les items sont chargés (`fit()` s'appuie sur le DataSet) ; ensuite le windowing s'applique au-delà du seuil. Fournissez `options.start` / `options.end` pour désactiver le cadrage automatique.
- vis-timeline est créé hors zone Angular : seuls les outputs repassent dans la zone.
- Les regroupements dynamiques génèrent les lanes depuis **toutes** les données (hors recherche) : changer de légende ne fait pas disparaître les lanes.
- Le composant observe sa taille (`ResizeObserver`) et se redessine.
- La copie de visuel (snapshot) et les « slices » de `jquery-table` ne sont pas proposés.

## Build et tests

```bash
npm run b6              # build de jquery-timeline
npm run cb6             # build core + organizer + jquery-timeline
npm run test:timeline   # tests karma (ChromeHeadless)
```

Démonstration et référence : routes `/timeline` et `/api/timeline` de l'application de démo (`npm start`).

## Publication

```bash
cd dist/oneteme/jquery-timeline
npm publish
```
