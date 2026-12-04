# Lattice Backup

**Sauvegarde locale, vérifiable et auditable vers plusieurs destinations.**

Auteur : [Max-Zzz](https://github.com/mengmax99)

**Langues :** [简体中文](README.md) · [English](README.en.md) · Français · [Русский](README.ru.md) · [한국어](README.ko.md) · [العربية](README.ar.md)

> [!WARNING]
> Lattice Backup est en cours de développement et n'a pas été entièrement testé.
> Des bogues ou des risques de perte de données sont possibles. Ne l'utilisez pas
> comme seule sauvegarde et vérifiez toujours la restauration.

> État : **Development Preview**. macOS et Linux doivent encore faire l'objet de
> tests de publication spécifiques.

## Présentation

Lattice Backup est une application de sauvegarde locale pour Windows, macOS et
Linux. Elle privilégie la détection de doublons, la vérification facultative par
empreinte, la stabilité des transferts volumineux, les instantanés incrémentiels,
les rapports multimédias et les copies vers plusieurs cibles.

[Voir les captures d'écran de l'interface](README.md#界面预览).

## Fonctions principales

- Déduplication par taille puis MD5, SHA-1 ou SHA-256.
- Copie vers plusieurs cibles, avec vérification indépendante.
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

## Crédits open source

Le projet ne revendique pas la paternité des composants tiers. Il repose sur
Tauri, React, Rust et d'autres projets open source. Les auteurs et licences de
`genpdf`, FFmpeg/FFprobe, des polices et des dépendances sont crédités dans
[ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) et
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Soutien

Le soutien volontaire finance le développement et les tests multiplateformes. Les
QR codes WeChat Pay et Alipay, la future page Afdian et les consignes de sécurité
sont dans [SPONSOR.md](SPONSOR.md). Un soutien ne constitue pas une licence
commerciale.

Confidentialité des données : [PRIVACY.md](PRIVACY.md).

## Licence

AGPL-3.0-or-later. Les organisations qui ne peuvent pas respecter l'AGPL peuvent
demander une [licence commerciale](COMMERCIAL_LICENSE.md). Voir
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) pour les composants tiers.
