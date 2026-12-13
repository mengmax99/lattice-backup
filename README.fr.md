# Lattice Backup

**Sauvegarde locale, vérifiable et auditable vers plusieurs destinations.**

Auteur : [Max-Zzz](https://github.com/mengmax99)

**Langues :** [简体中文](README.zh-CN.md) · [English](README.md) · Français · [Русский](README.ru.md) · [한국어](README.ko.md) · [العربية](README.ar.md)

> [!WARNING]
> Lattice Backup est en cours de développement et n'a pas été entièrement testé.
> Des bogues ou des risques de perte de données sont possibles. Ne l'utilisez pas
> comme seule sauvegarde et vérifiez toujours la restauration.

> État : **Development Preview**. macOS et Linux doivent encore faire l'objet de
> tests de publication spécifiques.

> Cette page est un aperçu condensé. Le [README anglais](README.md) contient la
> documentation complète.

## Présentation

Lattice Backup est une application de sauvegarde locale pour Windows, macOS et
Linux. Elle privilégie la détection de doublons, la vérification facultative par
empreinte, la stabilité des transferts volumineux, les instantanés incrémentiels,
les rapports multimédias et les copies vers plusieurs cibles.

[Voir les captures d'écran de l'interface](README.md#interface-preview).

## Fonctions principales

- Déduplication par taille puis MD5, SHA-1, SHA-256 ou XXH3-64.
- Copie vers plusieurs cibles, avec vérification indépendante.
- Export et vérification ASC MHL 2.0 (listes de hachage de livraison, empreintes de dossiers et racine, chaîne C4).
- Réglage des flux et tampons selon le stockage local, amovible ou réseau.
- Copie en flux, reprise, points de contrôle tous les 256 Mo et nouvelles tentatives.
- Instantanés immuables avec réutilisation par liens physiques.
- Clients SFTP, FTPS explicite/implicite et FTP natifs.
- Mots de passe dans le coffre d'identifiants du système.
- Rapports HTML, PDF A4 paysage, Excel, JSON et CSV.
- Analyse FFmpeg/FFprobe intégrée, images fixes et séquences de 5 ou 10 images.
- Interface et rapports en six langues, avec disposition RTL pour l'arabe.
- Vérification des mises à jour signées intégrée ; le serveur de mise à jour est
  configuré lors de la compilation de la version (les builds non configurés
  affichent un avis).

## Plateformes

| Plateforme / protocole | État |
| --- | --- |
| Windows 10 / 11 | Plateforme principale testée |
| macOS | Compilation source, expérimental |
| Linux | Compilation source, expérimental |
| SMB 2/3, UNC, lecteurs mappés | Via les montages du système |
| Montages Finder (macOS), GVFS (Linux) | Pris en charge |
| AFP, NFS, WebDAV | Via les montages du système |
| SFTP, FTPS, FTP | Clients natifs; FTP reste non chiffré |
| Baidu, Quark, 115, Aliyun Drive | Dossiers de synchronisation locaux uniquement |

## Compilation

```bash
npm ci
npm run prepare:media
npm run app
```

Les scripts de publication se trouvent dans `scripts/`. Consultez
[UPDATES.md](docs/UPDATES.md), [UPGRADING.md](docs/UPGRADING.md) et
[SECURITY.md](SECURITY.md).

## Téléchargement et mises à jour

- Les installateurs Windows (NSIS et MSI), leurs fichiers de signature `.sig`,
  le manifeste de mise à jour `latest.json` et les sommes de contrôle SHA-256
  sont publiés dans les
  [GitHub Releases](https://github.com/mengmax99/lattice-backup/releases).
- Les versions 0.8.5 et antérieures ne disposent pas de point de terminaison de
  mise à jour. Installez une fois la version 0.8.6 ou ultérieure manuellement ;
  les versions suivantes peuvent se mettre à jour depuis l'application.
- La vérification des mises à jour a lieu au plus une fois par jour ; elle
  demande une confirmation explicite avant le téléchargement ou l'installation.
  Les mises à jour sont refusées si leur signature ne correspond pas à la clé
  publique intégrée.

## Sécurité des données

- L'application s'exécute localement, n'envoie aucun fichier et ne contient
  aucune télémétrie.
- L'analyse ne fait que lire les fichiers sources.
- Les sauvegardes ne modifient, ne déplacent et ne suppriment jamais les
  fichiers sources.
- Les conflits inconnus ne sont jamais écrasés automatiquement.
- Les identifiants réseau sont gérés par le coffre du système ; l'application
  n'enregistre pas les mots de passe.
- Les rapports sont stockés dans le dossier `.lattice-reports` de chaque cible.

## Limites connues

- Les compilations macOS et Linux restent expérimentales.
- Les clients distants natifs utilisent l'authentification par mot de passe ;
  les clés SSH ne sont pas prises en charge.
- Les services cloud passent par leurs dossiers de synchronisation locaux ;
  aucune intégration OAuth officielle n'est fournie.
- Les tâches planifiées nécessitent que l'application soit en cours d'exécution.
- La réutilisation par liens physiques dépend du système de fichiers ; sinon une
  copie complète est effectuée.
- Chaque tâche rescanne les sources ; aucun index inter-tâches n'est disponible.
- L'outil ne réalise pas de sauvegarde système, de restauration bare-metal ni de
  sauvegarde cohérente de bases de données.

Voir le [README anglais](README.md) pour la documentation complète.

## Crédits open source

Le projet ne revendique pas la paternité des composants tiers. Il repose sur
Tauri, React, Rust et d'autres projets open source. Les auteurs et licences de
`genpdf`, FFmpeg/FFprobe, des polices et des dépendances sont crédités dans
[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) et
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Soutien

Le soutien volontaire finance le développement et les tests multiplateformes. Les
QR codes WeChat Pay, Alipay et Afdian, ainsi que les consignes de sécurité, sont
dans [SPONSOR.md](SPONSOR.md). Un soutien ne constitue pas une licence
commerciale.

Confidentialité des données : [PRIVACY.md](PRIVACY.md).

## Licence

AGPL-3.0-or-later. Les organisations qui ne peuvent pas respecter l'AGPL peuvent
demander une [licence commerciale](COMMERCIAL_LICENSE.md). Voir
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) pour les composants tiers.
