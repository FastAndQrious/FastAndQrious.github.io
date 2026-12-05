# Kit de référencement (à faire une seule fois)

Chaque action prend 5 à 15 minutes et continue d'amener du monde pendant des mois, sans rien faire de plus.
Ordre conseillé : de haut en bas. Les textes à copier sont en anglais (le marché Apify est mondial).

---

## 1. Google et Bing (le plus important) – 10 min

1. **Google Search Console** : https://search.google.com/search-console
   - « Ajouter une propriété » → « Préfixe de l'URL » → l'adresse de ton site.
   - Méthode « Balise HTML » : copie seulement la valeur `content="..."` dans la variable GitHub `GOOGLE_SITE_VERIFICATION`, relance le site, puis clique « Valider ».
   - Menu « Sitemaps » → ajoute `sitemap.xml`.
2. **Bing Webmaster Tools** : https://www.bing.com/webmasters → « Importer depuis Google Search Console » (1 clic).
   Bing alimente aussi la recherche de ChatGPT et de Copilot : c'est comme ça que les IA trouveront tes robots.

## 2. Lien affilié Apify – 5 min

https://apify.com/partners/affiliate → inscription. Une fois accepté, récupère ton code (ce qui suit `?fpr=` dans ton lien)
et mets-le dans la variable GitHub `APIFY_AFFILIATE_CODE` des deux dépôts (site et radar).
Tous les liens du site et des réponses proposées l'utiliseront. Tu touches une commission sur ce que dépensent sur Apify
les gens que tu amènes, en plus de tes robots. Interdit : la publicité payante avec ce lien.

## 3. Hacker News « Show HN » pour l'outil gratuit – 5 min

Les outils gratuits sans inscription sont bien reçus sur Show HN. Poste un mardi ou un mercredi vers 15 h (heure de Paris).
Lien : https://news.ycombinator.com/submit

- **Title** : `Show HN: Free in-browser checker for fake ChatGPT citations (Crossref + OpenAlex)`
- **URL** : `<ton site>/tools/fake-citation-checker/`
- **Premier commentaire (à poster toi-même juste après)** :

> I kept seeing students and even papers cite references that ChatGPT made up, so I built a small checker.
> Paste a bibliography: each reference is matched against Crossref and OpenAlex directly from your browser
> (no backend, nothing stored). It flags references that don't exist, DOIs that point to a different paper,
> wrong years and retracted papers. It's limited to 15 references at a time; I also run a paid bulk version on Apify for
> whole theses and APIs. Feedback welcome, especially on false positives.

Reste disponible 2 heures pour répondre aux commentaires : c'est ce qui fait monter le post.

## 4. AlternativeTo – 10 min par robot

https://alternativeto.net → « Suggest new application » (compte gratuit).

- **AI Video Clipper** → alternative à : OpusClip, Klap, Vizard
  > Turn long videos (podcasts, interviews, webinars) into vertical shorts automatically: AI picks the best moments,
  > face-tracking 9:16 reframe, animated captions, hook titles and hashtags. Pay per minute ($0.07), no subscription,
  > usable by API, n8n, Make or AI agents.
- **AI Auto Captions** → alternative à : Submagic, Captions.ai, Zubtitle
  > Burn animated word-by-word captions (TikTok, Hormozi, karaoke styles) into any video, or turn a script into a
  > faceless short with AI voiceover. $0.12 per video minute, no subscription, API and no-code ready.
- **Text to Speech** → alternative à : ElevenLabs, Speechify, NaturalReader
  > Convert text, PDFs and web pages into natural MP3 voiceovers with SRT subtitles. 300+ voices, 70+ languages,
  > $0.004 per 1,000 characters, no subscription.
- **Fake citation checker (gratuit)** → alternative à : Scite, Zotero
  > Free in-browser tool that checks whether references (often written by ChatGPT) really exist, using Crossref and OpenAlex.

## 5. Modèle n8n (le canal des agences) – 30 min

Les modèles publiés sur https://n8n.io/workflows sont très bien référencés sur Google et vus par des milliers
d'automatiseurs, ta cible exacte. Création du compte : https://creators.n8n.io/register
Idée n°1 : **« Podcast RSS → shorts verticaux → Google Drive »** (nouvel épisode → AI Video Clipper → clips + titres
dans Drive). Demande-moi le fichier JSON du modèle : je le prépare et tu n'as qu'à l'importer, le tester et le soumettre.
Après 3 modèles acceptés, tu deviens « Verified creator ».

## 6. Product Hunt (une seule fois, pour le Video Clipper) – 30 min

https://www.producthunt.com/posts/new · lancement un mardi, 9 h heure de Paris (minuit à San Francisco).

- **Name** : AI Video Clipper by Vivi Datas
- **Tagline** (60 caractères max) : `Podcasts to viral shorts, pay per minute, API-first`
- **Description** :
  > Paste a long video, get ready-to-post vertical clips: the AI picks the best moments, reframes on the speaker's face,
  > burns animated captions and writes a hook title, caption and hashtags for each clip. No subscription: $0.07 per source
  > minute. Works in one click, by API, in n8n/Make, or as a tool for AI agents (MCP).
- **Premier commentaire** : raconte pourquoi tu l'as fait et montre un vrai clip produit (ta vidéo de test).

## 7. Clé Stack Apps pour le chasseur de clients – 3 min

https://stackapps.com/apps/oauth/register → « Application Name » : Vivi Datas leads, « OAuth Domain » : `github.com`,
« Application Website » : ton site. Copie la **Key** (pas le secret) dans la variable GitHub `SE_KEY` du dépôt radar.
Elle fait passer le quota de 300 à 10 000 requêtes par jour.

## 8. Les vidéos qui se font toutes seules (optionnel)

Ton robot Auto Captions peut fabriquer des shorts de démo à partir d'un script. Une fois par semaine :
lance-le avec un script du type « Did you know ChatGPT invents 1 in 5 references? Here is how to check yours in 10 seconds… »,
puis publie le MP4 à la main sur YouTube Shorts / TikTok (1 minute). Les plateformes bloquent l'envoi automatique
par robot pour les comptes non audités, donc cette étape reste manuelle.

---

### Ce qu'on ne fait pas (et pourquoi)

- Poster automatiquement sur Reddit, dev.to, LinkedIn ou YouTube : comptes bannis ou contenus masqués.
- Faux avis, faux comptes, commentaires en masse : interdit partout, et ça tue la confiance d'Apify dans ton profil.
- Publicité payante avec le lien affilié : interdit par le programme Apify.
