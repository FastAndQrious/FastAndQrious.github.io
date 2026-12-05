# Vivi Datas – site vitrine

Site statique généré à partir de `products.json` et publié gratuitement par GitHub Pages.

- `products.json` : les robots (textes, prix, FAQ, mots-clés). Pour ajouter un robot, ajoute un bloc ici.
- `src/build.py` : fabrique le site dans `_site/` (pages, outils gratuits, sitemap, llms.txt pour les IA).
- `static/` : style, outils gratuits (`citation.js`, `subtitles.js`), images de partage (`og/`).
- `static/demo/<robot>.mp4` (ou .jpg/.gif) : si tu ajoutes un fichier ici, il s'affiche sur la page du robot.
- `.github/workflows/site.yml` : reconstruit et publie le site à chaque modification, et chaque lundi.
- `KIT_REFERENCEMENT.md` : les actions à faire une seule fois (Google, Bing, Hacker News, n8n...).

Variables du dépôt (Settings → Secrets and variables → Actions → onglet **Variables**) :

| Nom | Exemple | Obligatoire |
|---|---|---|
| `SITE_BASE_URL` | `https://fastandqrious.github.io` | oui |
| `APIFY_AFFILIATE_CODE` | ton code affilié Apify | conseillé |
| `CONTACT_EMAIL` | une adresse de contact | non |
| `GOATCOUNTER_CODE` | `vividatas` (statistiques de visite gratuites, sans cookies) | non |
| `GOOGLE_SITE_VERIFICATION` | valeur donnée par Google Search Console | non |

Tester en local : `python src/build.py` puis ouvrir `_site/index.html`. Tests des outils : `node tests/test_tools.js`.
