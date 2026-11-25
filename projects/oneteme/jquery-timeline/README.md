# @oneteme/jquery-timeline

Timeline déclarative basée sur [vis-timeline](https://visjs.github.io/vis-timeline/), intégrée à l'écosystème `@oneteme/jquery-*` :
barre de recherche (comme `jquery-table`), Organizer optionnel, thème par défaut surchargeable via des variables CSS `--jqt-*`.

> **Statut : en cours de développement.**

## Installation

```bash
npm install @oneteme/jquery-core @oneteme/jquery-organizer @oneteme/jquery-timeline vis-timeline vis-data
```

Peer dependencies : `@angular/*` >= 16.1, `@angular/material` / `@angular/cdk` ^16.1, `vis-timeline` ^7.7.3 || ^8, `vis-data` ^7.1.9 || ^8,
`@oneteme/jquery-core`, `@oneteme/jquery-organizer`.

## Build

```bash
npm run b6     # build jquery-timeline
npm run cb6    # build core + organizer + jquery-timeline
npm run test:timeline
```
