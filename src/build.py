"""
Builds the Vivi Datas showcase site (static, for GitHub Pages) from products.json.

  python src/build.py            -> writes the site into _site/

Pages: home, one landing page per robot, free tools (fake citation checker, SRT/VTT converter) in
English and French, llms.txt (for AI assistants), sitemap.xml, robots.txt, 404.
Live numbers (runs, users) are read from the public Apify API at build time and only shown once they
look good (an empty counter scares buyers away).

Settings (environment variables override products.json):
  SITE_BASE_URL            e.g. https://fastandqrious.github.io
  APIFY_AFFILIATE_CODE     your Apify affiliate code (adds ?fpr=... to every Apify link)
  CONTACT_EMAIL            shown in the footer and sent to Crossref as polite-pool contact
  GOATCOUNTER_CODE         free cookie-less analytics (https://www.goatcounter.com), e.g. "vividatas"
  GOOGLE_SITE_VERIFICATION Search Console meta tag value
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import shutil
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlencode, urlparse

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "_site"
TODAY = date.today().isoformat()

CFG = json.loads((ROOT / "products.json").read_text(encoding="utf-8"))
SITE = CFG["site"]
SITE["base_url"] = (os.environ.get("SITE_BASE_URL") or SITE["base_url"]).rstrip("/")
SITE["affiliate_code"] = os.environ.get("APIFY_AFFILIATE_CODE") or SITE.get("affiliate_code") or ""
SITE["contact_email"] = os.environ.get("CONTACT_EMAIL") or SITE.get("contact_email") or ""
SITE["goatcounter"] = os.environ.get("GOATCOUNTER_CODE") or SITE.get("goatcounter") or ""
SITE["gsv"] = os.environ.get("GOOGLE_SITE_VERIFICATION") or SITE.get("google_site_verification") or ""
PRODUCTS = CFG["products"]
BY_SLUG = {p["slug"]: p for p in PRODUCTS}
PREFIX = urlparse(SITE["base_url"]).path.rstrip("/")   # "" for user sites, "/repo" for project sites
USER = SITE["apify_user"]
e = html.escape


def url(path: str) -> str:
    """Site-internal link, works on user and project GitHub Pages."""
    return PREFIX + "/" + path.lstrip("/")


def asset(path: str) -> str:
    """Static file URL tagged with its content hash: browsers and the CDN can never serve an old version."""
    f = ROOT / path
    v = hashlib.sha1(f.read_bytes()).hexdigest()[:10] if f.exists() else TODAY
    return f"{url(path)}?v={v}"


def absurl(path: str) -> str:
    return SITE["base_url"] + "/" + path.lstrip("/")


def apify(slug: str, campaign: str = "site", extra: str = "") -> str:
    q = {"fpr": SITE["affiliate_code"]} if SITE["affiliate_code"] else {}
    q.update({"utm_source": "vividatas", "utm_medium": "website", "utm_campaign": campaign})
    return f"https://apify.com/{USER}/{slug}{extra}?{urlencode(q)}"


# ----------------------------------------------------------------------------- live stats

def fetch_stats() -> dict:
    stats = {}
    try:
        import requests
    except ImportError:
        return stats
    for p in PRODUCTS:
        try:
            r = requests.get(f"https://api.apify.com/v2/acts/{USER}~{p['slug']}", timeout=20)
            if r.ok:
                d = r.json().get("data", {})
                s = d.get("stats", {}) or {}
                stats[p["slug"]] = {"runs": s.get("totalRuns") or 0, "users": s.get("totalUsers") or 0,
                                    "rating": d.get("actorReviewRating"), "reviews": d.get("actorReviewCount") or 0}
        except Exception as ex:  # the site must build even if Apify is unreachable
            print(f"stats {p['slug']}: {ex}", file=sys.stderr)
    return stats


STATS = {} if os.environ.get("SKIP_STATS") else fetch_stats()


def social_proof(slug: str) -> str:
    s = STATS.get(slug) or {}
    bits = []
    if s.get("runs", 0) >= 100:
        bits.append(f"{s['runs']:,} runs")
    if s.get("users", 0) >= 20:
        bits.append(f"{s['users']:,} users")
    if s.get("rating") and s.get("reviews", 0) >= 3:
        bits.append(f"★ {s['rating']:.1f} ({s['reviews']} reviews)")
    return " · ".join(bits)


# ----------------------------------------------------------------------------- layout

def head(title: str, desc: str, path: str, lang: str = "en", alternates: dict | None = None,
         jsonld: list | None = None, og_image: str = "static/og/default.png") -> str:
    alt = ""
    for code, p in (alternates or {}).items():
        alt += f'<link rel="alternate" hreflang="{code}" href="{e(absurl(p))}">\n'
    if alternates:
        alt += f'<link rel="alternate" hreflang="x-default" href="{e(absurl(alternates.get("en", path)))}">\n'
    ld = "".join(f'<script type="application/ld+json">{json.dumps(j, ensure_ascii=False)}</script>\n' for j in (jsonld or []))
    gsv = f'<meta name="google-site-verification" content="{e(SITE["gsv"])}">\n' if SITE["gsv"] else ""
    gc = (f'<script data-goatcounter="https://{e(SITE["goatcounter"])}.goatcounter.com/count" async '
          f'src="//gc.zgo.at/count.js"></script>\n') if SITE["goatcounter"] else ""
    return f"""<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(absurl(path))}">
{alt}<meta property="og:type" content="website">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{e(absurl(path))}">
<meta property="og:image" content="{e(absurl(og_image))}">
<meta property="og:site_name" content="{e(SITE['name'])}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#5b3df5">
<link rel="icon" href="{url('static/favicon.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="{asset('static/style.css')}">
{gsv}{ld}{gc}</head>
<body>
"""


def nav(lang: str = "en") -> str:
    tools = url("tools/") if lang == "en" else url("fr/")
    label = "Free tools" if lang == "en" else "Outils gratuits"
    return f"""<header class="top"><div class="wrap">
<a class="logo" href="{url('')}"><i></i>{e(SITE['name'])}</a>
<nav><a href="{url('')}#tools">{'Robots' if lang == 'fr' else 'Tools'}</a><a href="{tools}">{label}</a>
<a class="hide-sm" href="{url('')}#integrations">API &amp; AI agents</a></nav>
</div></header>
<main>
"""


def footer(lang: str = "en") -> str:
    tools = " · ".join(f'<a href="{url(p["slug"] + "/")}">{e(p["name"])}</a>' for p in PRODUCTS)
    mail = f' · <a href="mailto:{e(SITE["contact_email"])}">{e(SITE["contact_email"])}</a>' if SITE["contact_email"] else ""
    disclose = ("Links to Apify may contain a referral code: it costs you nothing and supports this project."
                if lang == "en" else
                "Les liens vers Apify peuvent contenir un code de parrainage : cela ne vous coûte rien et soutient ce projet.")
    free = (f'<a href="{url("tools/pdf-to-text/")}">PDF to text converter</a> · '
            f'<a href="{url("tools/fake-citation-checker/")}">Fake citation checker</a> · '
            f'<a href="{url("tools/srt-vtt-converter/")}">SRT ↔ VTT converter</a> · '
            f'<a href="{url("fr/convertir-pdf-en-texte/")}">Convertir un PDF en texte</a> · '
            f'<a href="{url("fr/verificateur-citations/")}">Vérificateur de citations</a> · '
            f'<a href="{url("fr/convertisseur-srt-vtt/")}">Convertisseur SRT VTT</a>')
    return f"""</main>
<footer><div class="wrap"><div class="cols">
<div><b>{e(SITE['name'])}</b><br>{e(SITE['tagline'])}<br>Made in France{mail}</div>
<div style="max-width:620px">{tools}<br>{free}</div>
</div><p class="note">{disclose} Robots run on <a href="https://apify.com?{urlencode({'fpr': SITE['affiliate_code']}) if SITE['affiliate_code'] else ''}" rel="nofollow">Apify</a>.</p></div></footer>
</body></html>
"""


def write(path: str, content: str) -> None:
    f = OUT / path
    if path.endswith("/") or not Path(path).suffix:
        f = f / "index.html"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(content, encoding="utf-8")


def og_for(slug: str) -> str:
    return f"static/og/{slug}.png" if (ROOT / "static" / "og" / f"{slug}.png").exists() else "static/og/default.png"


def demo_media(slug: str) -> str:
    d = ROOT / "static" / "demo"
    for ext in ("mp4", "webm"):
        if (d / f"{slug}.{ext}").exists():
            poster = next((f' poster="{url(f"static/demo/{slug}.{x}")}"' for x in ("jpg", "png", "webp")
                           if (d / f"{slug}.{x}").exists()), "")
            return (f'<video src="{url(f"static/demo/{slug}.{ext}")}" controls playsinline preload="none"{poster} '
                    f'style="max-height:560px;display:block;margin:auto"></video>')
    for ext in ("gif", "jpg", "png", "webp"):
        if (d / f"{slug}.{ext}").exists():
            return f'<img src="{url(f"static/demo/{slug}.{ext}")}" alt="{e(BY_SLUG[slug]["name"])} example result" loading="lazy">'
    return ""


# ----------------------------------------------------------------------------- pages

def product_page(p: dict) -> None:
    slug, path = p["slug"], p["slug"] + "/"
    proof = social_proof(slug)
    run_link = apify(slug, slug)
    api_link = apify(slug, slug + "-api", "/api")
    ex = json.dumps(p.get("example_input", {}), indent=2, ensure_ascii=False)
    curl = (f"curl -X POST \"https://api.apify.com/v2/acts/{USER}~{slug}/run-sync-get-dataset-items?token=YOUR_APIFY_TOKEN\" \\\n"
            f"  -H \"Content-Type: application/json\" \\\n  -d '{ex}'")
    mcp = f"https://mcp.apify.com?tools={USER}/{slug}"
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in p["faq"]]}
    price_num = p["price"].split("$")[1].split()[0] if "$" in p["price"] else "0"
    app_ld = {"@context": "https://schema.org", "@type": "SoftwareApplication", "name": p["name"],
              "applicationCategory": "MultimediaApplication" if "video" in slug or "speech" in slug or "caption" in slug
              else "DeveloperApplication",
              "operatingSystem": "Web, API", "description": p["description"], "url": absurl(path),
              "offers": {"@type": "Offer", "price": price_num, "priceCurrency": "USD", "description": p["price"]}}
    crumbs_ld = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": SITE["name"], "item": absurl("")},
        {"@type": "ListItem", "position": 2, "name": p["name"], "item": absurl(path)}]}
    free_btn = ""
    if p.get("free_tool"):
        free_btn = f'<a class="btn ghost" href="{url("tools/" + p["free_tool"] + "/")}">Try the free online version</a>'
    media = demo_media(slug)
    related = "".join(f'<li><a href="{url(o["slug"] + "/")}">{e(o["name"])}</a>: {e(o["description"].split(".")[0])}.</li>'
                      for o in PRODUCTS if o["slug"] != slug)
    alts = ", ".join(p.get("alternatives", []))
    body = head(p["title"], p["description"], path, jsonld=[app_ld, faq_ld, crumbs_ld], og_image=og_for(slug)) + nav() + f"""
<div class="wrap"><p class="crumbs"><a href="{url('')}">{e(SITE['name'])}</a> › {e(p['name'])}</p></div>
<section class="hero"><div class="wrap">
<span class="kicker">{e(p['price'])}</span>
<h1>{e(p['h1'])}</h1>
<p class="lead">{e(p['description'])}</p>
<div class="btn-row"><a class="btn primary" href="{e(run_link)}" rel="sponsored noopener">Try it on Apify →</a>{free_btn}
<a class="btn ghost" href="#api">API, n8n &amp; AI agents</a></div>
{f'<p class="note" style="margin-top:14px">{e(proof)}</p>' if proof else ''}
</div></section>
{f'<section><div class="wrap">{media}</div></section>' if media else ''}
<section><div class="wrap two">
<div><h2>What it does</h2><ul class="ticks">{''.join(f'<li>{e(f)}</li>' for f in p['features'])}</ul></div>
<div class="pricebox"><div class="note" style="color:#bfb6f5">Pay per use</div><div class="big">{e(p['price'])}</div>
<p>{e(p['price_note'])} No subscription, nothing to install. The Apify free plan includes monthly credit, enough to test.</p>
<a class="btn primary" href="{e(run_link)}" rel="sponsored noopener" style="background:#fff;color:#2b2160">Start free →</a></div>
</div></section>
<section><div class="wrap two">
<div><h2>Who it's for</h2><ul class="ticks">{''.join(f'<li>{e(w)}</li>' for w in p['who'])}</ul></div>
<div><h2>How it works</h2><ol class="steps">{''.join(f'<li>{e(s)}</li>' for s in p['steps'])}</ol></div>
</div></section>
<section id="api"><div class="wrap">
<h2>Use it from code, n8n, Make or an AI agent</h2>
<p>Every run is available through the Apify API. One HTTP call starts the robot and returns the results as JSON:</p>
<pre><code>{e(curl)}</code></pre>
<div class="grid">
<div class="card"><h3>n8n &amp; Make</h3><p>Use the official Apify node (n8n) or app (Make): action “Run an Actor”, Actor <code>{e(USER)}/{e(slug)}</code>, then read the dataset items.</p></div>
<div class="card"><h3>AI agents (MCP)</h3><p>Give Claude, ChatGPT, Cursor or any MCP client this tool through the Apify MCP server:</p><pre><code>{e(mcp)}</code></pre></div>
<div class="card"><h3>API reference</h3><p>Input schema, output fields and client libraries (Python, JavaScript).</p><div class="links"><a href="{e(api_link)}" rel="sponsored noopener">Open the API docs →</a></div></div>
</div>
</div></section>
{f'<section><div class="wrap"><h2>A pay-per-use alternative</h2><p>Looking for an alternative to {e(alts)}? {e(p["name"])} does the job on demand, billed per use, with no seat or monthly plan, and plugs into your own automations.</p></div></section>' if alts else ''}
<section><div class="wrap"><h2>FAQ</h2>
{''.join(f'<details><summary>{e(q)}</summary><p>{e(a)}</p></details>' for q, a in p['faq'])}
</div></section>
<section><div class="wrap"><h2>More tools</h2><ul>{related}</ul></div></section>
<section><div class="wrap"><div class="cta-band"><h2>Ready to try {e(p['name'])}?</h2>
<a class="btn primary" href="{e(run_link)}" rel="sponsored noopener">Run it on Apify →</a></div></div></section>
""" + footer()
    write(path, body)


def card(p: dict) -> str:
    proof = social_proof(p["slug"])
    return f"""<div class="card"><h3><a href="{url(p['slug'] + '/')}">{e(p['name'])}</a></h3>
<p>{e(p['description'])}</p><p class="price">{e(p['price'])}{' · <span class="note">' + e(proof) + '</span>' if proof else ''}</p>
<div class="links"><a href="{url(p['slug'] + '/')}">Details</a><a href="{e(apify(p['slug'], 'home'))}" rel="sponsored noopener">Run on Apify →</a></div></div>"""


def home() -> None:
    org = {"@context": "https://schema.org", "@type": "Organization", "name": SITE["name"], "url": absurl(""),
           "logo": absurl("static/favicon.svg")}
    items = {"@context": "https://schema.org", "@type": "ItemList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "url": absurl(p["slug"] + "/"), "name": p["name"]} for i, p in enumerate(PRODUCTS)]}
    body = head(f"{SITE['name']}: AI video, audio & document tools (API, n8n, AI agents)",
                "Pay-per-use AI robots: podcast to viral shorts, animated captions, text to speech, fake citation checker, "
                "Whisper transcription, PDF to Markdown and OCR. API, n8n, Make and MCP ready.", "", jsonld=[org, items]) + nav() + f"""
<section class="hero"><div class="wrap">
<span class="kicker">Pay per use · no subscription</span>
<h1>AI robots that do the boring media work for you</h1>
<p class="lead">Turn podcasts into viral shorts, caption videos, voice your texts, check AI-written references and
make documents readable by AI. Run them in one click, by API, from n8n or Make, or let your AI agent call them.</p>
<div class="btn-row"><a class="btn primary" href="#tools">See the robots</a>
<a class="btn ghost" href="{url('tools/')}">Free online tools</a></div>
</div></section>
<section id="tools"><div class="wrap"><h2>The robots</h2><div class="grid">{''.join(card(p) for p in PRODUCTS)}</div></div></section>
<section><div class="wrap"><h2>Free online tools</h2><div class="grid">
<div class="card"><span class="tag">Free</span><h3><a href="{url('tools/pdf-to-text/')}">PDF to text &amp; Markdown</a></h3><p>Extract clean text from any PDF, ready for ChatGPT. Runs in your browser, nothing is uploaded.</p></div>
<div class="card"><span class="tag">Free</span><h3><a href="{url('tools/fake-citation-checker/')}">Fake citation checker</a></h3><p>Paste a bibliography written with ChatGPT and see which references really exist.</p></div>
<div class="card"><span class="tag">Free</span><h3><a href="{url('tools/srt-vtt-converter/')}">SRT ↔ VTT converter</a></h3><p>Convert subtitles, shift their timing or extract the text, right in your browser.</p></div>
</div></div></section>
<section id="integrations"><div class="wrap"><h2>Works where you already work</h2><div class="grid">
<div class="card"><h3>One click</h3><p>Open a robot on Apify, paste your link, press Start. Results as files, JSON, CSV or Excel.</p></div>
<div class="card"><h3>API &amp; no-code</h3><p>Call any robot over HTTP, or with the official Apify node for n8n and app for Make. Schedule runs, chain them, send results anywhere.</p></div>
<div class="card"><h3>AI agents</h3><p>Every robot is an MCP tool through <code>mcp.apify.com</code>. Agents can even pay per run on their own (x402, Skyfire).</p></div>
</div></div></section>
""" + footer()
    write("", body)


def tools_index() -> None:
    body = head("Free online tools: fake citation checker, SRT to VTT converter | " + SITE["name"],
                "Free browser tools: PDF to text and Markdown, check if references written by ChatGPT are real, convert SRT and VTT subtitles.",
                "tools/", alternates={"en": "tools/", "fr": "fr/"}) + nav() + f"""
<section class="hero"><div class="wrap"><span class="kicker">Free · no sign-up</span><h1>Free online tools</h1>
<p class="lead">Small, fast tools that run in your browser. Need more volume or automation? Each one has a big brother robot.</p></div></section>
<section><div class="wrap"><div class="grid">
<div class="card"><h3><a href="{url('tools/pdf-to-text/')}">PDF to text &amp; Markdown converter</a></h3><p>Clean text with headings, lists and tables. Nothing is uploaded.</p></div>
<div class="card"><h3><a href="{url('tools/fake-citation-checker/')}">Fake citation checker</a></h3><p>Detect hallucinated references in AI-written text (Crossref + OpenAlex).</p></div>
<div class="card"><h3><a href="{url('tools/srt-vtt-converter/')}">SRT ↔ VTT converter</a></h3><p>Convert, shift timings, extract text. Nothing is uploaded.</p></div>
</div></div></section>""" + footer()
    write("tools/", body)
    body = head("Outils gratuits en ligne : vérificateur de citations, convertisseur SRT VTT | " + SITE["name"],
                "Outils gratuits dans le navigateur : convertir un PDF en texte, vérifier si les références écrites par ChatGPT existent, convertir des sous-titres SRT et VTT.",
                "fr/", lang="fr", alternates={"en": "tools/", "fr": "fr/"}) + nav("fr") + f"""
<section class="hero"><div class="wrap"><span class="kicker">Gratuit · sans inscription</span><h1>Outils gratuits en ligne</h1>
<p class="lead">Des outils simples qui tournent dans votre navigateur.</p></div></section>
<section><div class="wrap"><div class="grid">
<div class="card"><h3><a href="{url('fr/convertir-pdf-en-texte/')}">Convertir un PDF en texte ou Markdown</a></h3><p>Titres, listes et tableaux conservés. Rien n'est envoyé.</p></div>
<div class="card"><h3><a href="{url('fr/verificateur-citations/')}">Vérificateur de fausses citations</a></h3><p>Repérez les références inventées par ChatGPT dans un mémoire ou un article.</p></div>
<div class="card"><h3><a href="{url('fr/convertisseur-srt-vtt/')}">Convertisseur SRT ↔ VTT</a></h3><p>Convertir, décaler, extraire le texte de sous-titres.</p></div>
</div></div></section>""" + footer("fr")
    write("fr/", body)


CITATION = {
    "en": {
        "path": "tools/fake-citation-checker/", "lang": "en",
        "title": "Fake Citation Checker: are ChatGPT references real? (free)",
        "desc": "Free tool: paste a bibliography and instantly see which references are real, wrong or invented by ChatGPT. Checks DOIs, titles, authors and years against Crossref and OpenAlex.",
        "h1": "Are these references real? Free fake citation checker",
        "lead": "ChatGPT and other AI tools often invent references that look perfect. Paste your bibliography: each reference is checked against Crossref and OpenAlex (150+ million publications) right in your browser.",
        "placeholder": "Paste your references here, one per line or numbered:\n\n1. Vaswani, A. et al. (2017). Attention is all you need. NeurIPS.\n2. Smith, J. (2021). Quantum gardening for beginners. Journal of Imaginary Results, 12(3), 45-67.",
        "how": [("How does it work?", "Each reference is split out, its DOI or title is searched in Crossref and OpenAlex, and the closest real publication is compared on title, authors and year."),
                ("What do the colours mean?", "Green: the publication exists and matches. Orange: a close publication exists but some details differ. Red: nothing matches, the DOI points to another paper, or the paper was retracted."),
                ("Is my text sent anywhere?", "Only the references themselves are sent to the public Crossref and OpenAlex APIs from your browser. Nothing is stored by this site."),
                ("Why does ChatGPT invent citations?", "Language models write text that looks plausible. A reference is just text to them, so titles, authors, journals and DOIs can be mixed or made up."),
                ("Can I check a whole thesis, a PDF or a Word file?", "The free tool checks 15 references at a time. The AI Citation Checker robot checks unlimited references, extracts them from full text, verifies books (ISBN) and US case law, and works by API.")],
        "upsell": "Checking a whole thesis, many files, books or legal citations? The <b>AI Citation Checker</b> robot does it in bulk, by API or n8n, for $0.01 per reference.",
        "cta": "Open AI Citation Checker →",
    },
    "fr": {
        "path": "fr/verificateur-citations/", "lang": "fr",
        "title": "Vérificateur de fausses citations ChatGPT (gratuit)",
        "desc": "Outil gratuit : collez une bibliographie et voyez tout de suite quelles références sont réelles, fausses ou inventées par ChatGPT. Vérifie DOI, titres, auteurs et années.",
        "h1": "Vos références existent-elles vraiment ? Vérificateur gratuit",
        "lead": "ChatGPT et les autres IA inventent souvent des références qui ont l'air parfaites. Collez votre bibliographie : chaque référence est comparée à Crossref et OpenAlex (plus de 150 millions de publications), directement dans votre navigateur.",
        "placeholder": "Collez vos références ici, une par ligne ou numérotées :\n\n1. Vaswani, A. et al. (2017). Attention is all you need. NeurIPS.\n2. Dupont, J. (2021). Le jardinage quantique pour débutants. Revue des résultats imaginaires, 12(3), 45-67.",
        "how": [("Comment ça marche ?", "Chaque référence est isolée, son DOI ou son titre est cherché dans Crossref et OpenAlex, puis la publication réelle la plus proche est comparée (titre, auteurs, année)."),
                ("Que veulent dire les couleurs ?", "Vert : la publication existe et correspond. Orange : une publication proche existe mais des détails diffèrent. Rouge : rien ne correspond, le DOI pointe vers un autre article, ou l'article a été rétracté."),
                ("Mon texte est-il envoyé quelque part ?", "Seules les références sont envoyées aux API publiques Crossref et OpenAlex depuis votre navigateur. Ce site ne stocke rien."),
                ("Pourquoi ChatGPT invente-t-il des sources ?", "Un modèle de langage écrit un texte plausible. Pour lui, une référence n'est que du texte : titres, auteurs, revues et DOI peuvent être mélangés ou inventés."),
                ("Puis-je vérifier un mémoire entier, un PDF ou un Word ?", "La version gratuite vérifie 15 références à la fois. Le robot AI Citation Checker vérifie des bibliographies entières, extrait les références d'un texte complet, vérifie les livres (ISBN) et fonctionne par API.")],
        "upsell": "Un mémoire entier, beaucoup de fichiers, des livres ? Le robot <b>AI Citation Checker</b> le fait en masse, par API ou n8n, pour 0,01 $ par référence.",
        "cta": "Ouvrir AI Citation Checker →",
    },
}

SUBS = {
    "en": {
        "path": "tools/srt-vtt-converter/", "lang": "en",
        "title": "SRT to VTT converter (and VTT to SRT), shift subtitle timing: free",
        "desc": "Free online subtitle converter: SRT to VTT, VTT to SRT, shift timings by seconds, extract plain text. Runs in your browser, nothing is uploaded.",
        "h1": "SRT ↔ VTT converter and subtitle time shifter",
        "lead": "Convert subtitles between SRT and WebVTT, fix out-of-sync subtitles or get the plain text. Everything runs in your browser.",
        "shift_label": "Shift (seconds, e.g. 2.5 or -1.2)", "open": "Open a .srt or .vtt file",
        "how": [("What is the difference between SRT and VTT?", "Both store subtitle text with timings. SRT uses a comma before milliseconds and numbered blocks; WebVTT starts with WEBVTT, uses a dot and is the format HTML5 video players read."),
                ("How do I fix subtitles that are out of sync?", "Enter the delay in seconds (negative to show them earlier) and press Shift timing."),
                ("Are my files uploaded?", "No. The conversion happens in your browser."),
                ("Can I create subtitles from a video?", "Yes, with the Audio & Video to Text robot (transcription to SRT/VTT) or AI Auto Captions (animated captions burned into the video).")],
        "upsell": "No subtitles yet? <b>AI Auto Captions</b> burns animated TikTok-style captions into your video, and <b>Audio &amp; Video to Text</b> creates SRT/VTT files from any audio.",
    },
    "fr": {
        "path": "fr/convertisseur-srt-vtt/", "lang": "fr",
        "title": "Convertisseur SRT en VTT (et VTT en SRT), décaler des sous-titres : gratuit",
        "desc": "Convertisseur de sous-titres gratuit : SRT en VTT, VTT en SRT, décalage en secondes, extraction du texte. Tout se passe dans votre navigateur.",
        "h1": "Convertisseur SRT ↔ VTT et décalage de sous-titres",
        "lead": "Convertissez des sous-titres entre SRT et WebVTT, recalez des sous-titres décalés ou récupérez le texte brut. Rien n'est envoyé sur Internet.",
        "shift_label": "Décalage (secondes, ex. 2,5 ou -1,2)", "open": "Ouvrir un fichier .srt ou .vtt",
        "how": [("Quelle différence entre SRT et VTT ?", "Les deux contiennent le texte et les horaires. Le SRT utilise une virgule avant les millisecondes et des blocs numérotés ; le WebVTT commence par WEBVTT, utilise un point et c'est le format lu par les lecteurs vidéo HTML5."),
                ("Comment recaler des sous-titres décalés ?", "Indiquez le décalage en secondes (négatif pour les afficher plus tôt) puis cliquez sur Décaler."),
                ("Mes fichiers sont-ils envoyés ?", "Non, tout se passe dans votre navigateur."),
                ("Puis-je créer des sous-titres à partir d'une vidéo ?", "Oui, avec le robot Audio & Video to Text (transcription en SRT/VTT) ou AI Auto Captions (sous-titres animés incrustés dans la vidéo).")],
        "upsell": "Pas encore de sous-titres ? <b>AI Auto Captions</b> incruste des sous-titres animés façon TikTok dans votre vidéo, et <b>Audio &amp; Video to Text</b> crée des fichiers SRT/VTT à partir de n'importe quel audio.",
    },
}


PDFTOOL = {
    "en": {
        "path": "tools/pdf-to-text/", "lang": "en",
        "title": "PDF to Text Converter – Free, No Upload (PDF to Markdown)",
        "desc": "Convert PDF to text or Markdown for free, right in your browser: nothing is uploaded. Keeps headings, lists and tables, repairs broken lines, removes headers and page numbers. Ready for ChatGPT and Claude.",
        "h1": "PDF to Text & Markdown Converter",
        "lead": "Get clean, copy-ready text out of any PDF in seconds. Your file never leaves your computer: the conversion runs in your browser. Headings, lists and simple tables are kept, broken lines and hyphens are repaired, headers and page numbers are removed.",
        "kicker": "Free · private · no sign-up",
        "drop": "Drop your PDF here or click to choose", "drop_sub": "Several files at once are fine. Nothing is uploaded.",
        "md": "Markdown (for AI, Notion, Obsidian)", "txt": "Plain text",
        "headers": "Remove headers, footers & page numbers", "markers": "Mark page breaks", "pages": "Pages (e.g. 1-5, 8)",
        "howto": [("Drop your PDF", "Drag one or several PDFs onto the box, or click to pick them. Password-protected files are supported."),
                  ("Pick the format", "Markdown keeps titles, lists and tables (ideal for ChatGPT, Claude, Notion). Plain text is the simplest."),
                  ("Copy or download", "Copy the text in one click or download it as a .md or .txt file. The word and AI-token count tells you if it fits in a chat.")],
        "why_title": "Why PDF to Markdown for AI?",
        "why": "Chatbots and RAG pipelines understand structure: a heading marked with # or a real table helps them answer better than a wall of text with broken lines. Converting to Markdown first also cuts tokens and avoids the line breaks, page numbers and running headers that confuse models.",
        "faq": [("Is it really free?", "Yes. No sign-up and no page limit: your own computer does the work, so very large PDFs simply take a little longer."),
                ("Are my PDFs uploaded somewhere?", "No. The PDF is read by your browser with the open-source pdf.js library and never sent to a server. You can even disconnect from the Internet once the page is loaded."),
                ("Why is the result empty?", "Your PDF is probably scanned: the pages are pictures without a text layer. Text has to be recognised with OCR first; the Scan to AI robot does that."),
                ("Are tables and headings kept?", "Headings (detected from the font size), bullet and numbered lists and simple tables are rebuilt in Markdown. Complex tables with merged cells are better handled by the Doc to AI robot."),
                ("How do I use the text with ChatGPT or Claude?", "Choose Markdown, click Copy and paste it into your chat. The token counter shows whether the document fits in one message; if not, use the page selector to send it in parts."),
                ("Can I convert hundreds of PDFs automatically?", "Yes: the Doc to AI robot converts PDF, Word, PowerPoint and Excel files in bulk, by API, n8n or Make, into Markdown and AI-ready chunks, for $1 per 1,000 pages.")],
        "upsell": "<b>Hundreds of files, Word or PowerPoint, chunks for RAG?</b> The <b>Doc to AI</b> robot does it in bulk by API, n8n or Make, with tables preserved, for $1 per 1,000 pages.",
        "scan_cta": "Scan to AI (OCR) →", "doc_cta": "Doc to AI →",
    },
    "fr": {
        "path": "fr/convertir-pdf-en-texte/", "lang": "fr",
        "title": "Convertir un PDF en texte – gratuit, sans envoi (PDF en Markdown)",
        "desc": "Convertissez un PDF en texte ou en Markdown gratuitement, directement dans votre navigateur : rien n'est envoyé. Titres, listes et tableaux conservés, lignes coupées réparées, en-têtes et numéros de page supprimés.",
        "h1": "Convertir un PDF en texte ou en Markdown",
        "lead": "Récupérez en quelques secondes le texte propre de n'importe quel PDF. Votre fichier ne quitte jamais votre ordinateur : la conversion se fait dans votre navigateur. Titres, listes et tableaux simples sont conservés, les lignes et mots coupés sont recollés, les en-têtes et numéros de page supprimés.",
        "kicker": "Gratuit · confidentiel · sans inscription",
        "drop": "Déposez votre PDF ici ou cliquez pour le choisir", "drop_sub": "Plusieurs fichiers à la fois, c'est possible. Rien n'est envoyé.",
        "md": "Markdown (pour l'IA, Notion, Obsidian)", "txt": "Texte brut",
        "headers": "Supprimer en-têtes, pieds de page et numéros", "markers": "Marquer les changements de page", "pages": "Pages (ex. 1-5, 8)",
        "howto": [("Déposez votre PDF", "Glissez un ou plusieurs PDF dans le cadre, ou cliquez pour les choisir. Les fichiers protégés par mot de passe sont acceptés."),
                  ("Choisissez le format", "Le Markdown garde les titres, listes et tableaux (idéal pour ChatGPT, Claude, Notion). Le texte brut est le plus simple."),
                  ("Copiez ou téléchargez", "Copiez le texte en un clic ou téléchargez-le en .md ou .txt. Le compteur de mots et de tokens IA indique s'il tient dans une conversation.")],
        "why_title": "Pourquoi convertir un PDF en Markdown pour l'IA ?",
        "why": "Les chatbots et les systèmes RAG comprennent la structure : un titre marqué par # ou un vrai tableau les aide à mieux répondre qu'un bloc de texte aux lignes coupées. Passer par le Markdown réduit aussi le nombre de tokens et supprime les sauts de ligne, numéros de page et en-têtes qui perturbent les modèles.",
        "faq": [("C'est vraiment gratuit ?", "Oui. Sans inscription et sans limite de pages : c'est votre ordinateur qui travaille, les très gros PDF prennent donc simplement un peu plus de temps."),
                ("Mes PDF sont-ils envoyés quelque part ?", "Non. Le PDF est lu par votre navigateur avec la bibliothèque libre pdf.js et n'est jamais envoyé sur un serveur. Vous pouvez même vous déconnecter d'Internet une fois la page chargée."),
                ("Pourquoi le résultat est-il vide ?", "Votre PDF est sans doute scanné : les pages sont des images sans couche texte. Il faut d'abord reconnaître le texte par OCR, ce que fait le robot Scan to AI."),
                ("Les tableaux et les titres sont-ils conservés ?", "Les titres (repérés par la taille de police), les listes à puces et numérotées et les tableaux simples sont reconstruits en Markdown. Les tableaux complexes à cellules fusionnées sont mieux traités par le robot Doc to AI."),
                ("Comment utiliser le texte avec ChatGPT ou Claude ?", "Choisissez Markdown, cliquez sur Copier et collez dans votre conversation. Le compteur de tokens indique si le document tient en un message ; sinon, utilisez le choix des pages pour l'envoyer en plusieurs parties."),
                ("Puis-je convertir des centaines de PDF automatiquement ?", "Oui : le robot Doc to AI convertit en masse des PDF, Word, PowerPoint et Excel, par API, n8n ou Make, en Markdown et en morceaux prêts pour l'IA, pour 1 $ les 1 000 pages.")],
        "upsell": "<b>Des centaines de fichiers, du Word ou du PowerPoint, des morceaux pour un RAG ?</b> Le robot <b>Doc to AI</b> le fait en masse par API, n8n ou Make, tableaux conservés, pour 1 $ les 1 000 pages.",
        "scan_cta": "Scan to AI (OCR) →", "doc_cta": "Doc to AI →",
    },
}


def pdf_pages() -> None:
    alts = {"en": PDFTOOL["en"]["path"], "fr": PDFTOOL["fr"]["path"]}
    for lang, c in PDFTOOL.items():
        faq, faq_ld = faq_block(c["faq"])
        howto_ld = {"@context": "https://schema.org", "@type": "HowTo", "name": c["h1"], "inLanguage": lang,
                    "step": [{"@type": "HowToStep", "position": i + 1, "name": n, "text": d} for i, (n, d) in enumerate(c["howto"])]}
        body = head(c["title"], c["desc"], c["path"], lang=lang, alternates=alts,
                    jsonld=[tool_ld(c["h1"], c["desc"], c["path"], lang), howto_ld, faq_ld], og_image=og_for("doc-to-ai")) + nav(lang) + f"""
<section class="hero" style="padding-bottom:16px"><div class="wrap">
<span class="kicker">{e(c['kicker'])}</span>
<h1>{e(c['h1'])}</h1><p class="lead">{e(c['lead'])}</p></div></section>
<section style="padding-top:0"><div class="wrap"><div class="tool">
<input type="file" id="pt-file" class="sr" accept="application/pdf,.pdf" multiple>
<label class="drop" id="pt-drop" for="pt-file"><span class="ico" aria-hidden="true">📄</span><strong>{e(c['drop'])}</strong><span class="sub">{e(c['drop_sub'])}</span></label>
<div class="options">
<label><input type="radio" name="pt-format" id="pt-md" checked> {e(c['md'])}</label>
<label><input type="radio" name="pt-format" id="pt-txt"> {e(c['txt'])}</label>
<label><input type="checkbox" id="pt-headers" checked> {e(c['headers'])}</label>
<label><input type="checkbox" id="pt-markers"> {e(c['markers'])}</label>
<label>{e(c['pages'])} <input type="text" id="pt-range" inputmode="numeric" placeholder="1-5, 8"></label>
</div>
<form class="pw" id="pt-password" onsubmit="return false"><span id="pt-password-label"></span><input type="password" id="pt-password-input" autocomplete="off"><button class="btn primary" id="pt-password-btn" type="button">OK</button></form>
<div class="progress" id="pt-progress"><i></i></div>
<p class="note" id="pt-status" aria-live="polite"></p>
<div class="upsell" id="pt-scan" style="display:none"><span id="pt-scan-text"></span><div class="btn-row" style="margin-top:10px">
<a class="btn primary" href="{e(apify('scan-to-ai', 'pdf-tool-scan-' + lang))}" rel="sponsored noopener">{e(c['scan_cta'])}</a></div></div>
<div id="pt-results">
<p class="statsline" id="pt-stats"></p>
<label class="sr" for="pt-output">Result</label>
<textarea id="pt-output" spellcheck="false"></textarea>
<div class="toolbar"><button class="btn primary" id="pt-copy" type="button">Copy</button>
<button class="btn ghost" id="pt-download" type="button">Download</button></div>
</div>
<div class="upsell" id="pt-upsell" style="display:none">{c['upsell']}<div class="btn-row" style="margin-top:10px">
<a class="btn primary" href="{e(apify('doc-to-ai', 'pdf-tool-' + lang))}" rel="sponsored noopener">{e(c['doc_cta'])}</a>
<a class="btn ghost" href="{e(apify('scan-to-ai', 'pdf-tool-' + lang))}" rel="sponsored noopener">{e(c['scan_cta'])}</a></div></div>
</div></div></section>
<section><div class="wrap two">
<div><h2>{'How it works' if lang == 'en' else 'Comment ça marche'}</h2><ol class="steps">{''.join(f'<li><b>{e(n)}</b><br>{e(d)}</li>' for n, d in c['howto'])}</ol></div>
<div><h2>{e(c['why_title'])}</h2><p>{e(c['why'])}</p></div>
</div></section>
<section><div class="wrap"><h2>FAQ</h2>{faq}</div></section>
<section><div class="wrap"><div class="cta-band"><div>{c['upsell']}</div>
<a class="btn primary" href="{e(apify('doc-to-ai', 'pdf-tool-band-' + lang))}" rel="sponsored noopener">{e(c['doc_cta'])}</a></div></div></section>
<script src="{asset('static/pdflayout.js')}"></script>
<script type="module" src="{asset('static/pdftool.js')}"></script>
""" + footer(lang)
        write(c["path"], body)


def faq_block(items) -> tuple[str, dict]:
    ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in items]}
    return "".join(f"<details><summary>{e(q)}</summary><p>{e(a)}</p></details>" for q, a in items), ld


def tool_ld(name: str, desc: str, path: str, lang: str) -> dict:
    return {"@context": "https://schema.org", "@type": "WebApplication", "name": name, "description": desc,
            "url": absurl(path), "applicationCategory": "UtilitiesApplication", "operatingSystem": "Any (browser)",
            "inLanguage": lang, "isAccessibleForFree": True, "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}}


def citation_pages() -> None:
    alts = {"en": CITATION["en"]["path"], "fr": CITATION["fr"]["path"]}
    for lang, c in CITATION.items():
        faq, faq_ld = faq_block(c["how"])
        mailto = json.dumps(SITE["contact_email"]) if SITE["contact_email"] else "null"
        body = head(c["title"], c["desc"], c["path"], lang=lang, alternates=alts,
                    jsonld=[tool_ld(c["h1"], c["desc"], c["path"], lang), faq_ld], og_image=og_for("ai-citation-checker")) + nav(lang) + f"""
<section class="hero" style="padding-bottom:16px"><div class="wrap">
<span class="kicker">{'Free · no sign-up' if lang == 'en' else 'Gratuit · sans inscription'}</span>
<h1>{e(c['h1'])}</h1><p class="lead">{e(c['lead'])}</p></div></section>
<section style="padding-top:0"><div class="wrap"><div class="tool">
<label class="sr" for="cc-input">References</label>
<textarea id="cc-input" placeholder="{e(c['placeholder'])}"></textarea>
<div class="toolbar"><button class="btn primary" id="cc-run" type="button">…</button></div>
<div class="progress" id="cc-progress"><i></i></div>
<div class="summary" id="cc-summary"></div>
<div class="results" id="cc-results" aria-live="polite"></div>
<div class="upsell" id="cc-upsell" style="display:none">{c['upsell']}<div class="btn-row" style="margin-top:10px">
<a class="btn primary" href="{e(apify('ai-citation-checker', 'free-tool-' + lang))}" rel="sponsored noopener">{e(c['cta'])}</a>
<a class="btn ghost" href="{url('ai-citation-checker/')}">{'Learn more' if lang == 'en' else 'En savoir plus'}</a></div></div>
</div></div></section>
<section><div class="wrap"><h2>FAQ</h2>{faq}</div></section>
<section><div class="wrap"><div class="cta-band"><div>{c['upsell']}</div>
<a class="btn primary" href="{e(apify('ai-citation-checker', 'free-tool-band-' + lang))}" rel="sponsored noopener">{e(c['cta'])}</a></div></div></section>
<script>window.CC_MAILTO={mailto};</script>
<script src="{asset('static/citation.js')}" defer></script>
""" + footer(lang)
        write(c["path"], body)


def subtitle_pages() -> None:
    alts = {"en": SUBS["en"]["path"], "fr": SUBS["fr"]["path"]}
    for lang, c in SUBS.items():
        faq, faq_ld = faq_block(c["how"])
        body = head(c["title"], c["desc"], c["path"], lang=lang, alternates=alts,
                    jsonld=[tool_ld(c["h1"], c["desc"], c["path"], lang), faq_ld], og_image=og_for("auto-captions-video")) + nav(lang) + f"""
<section class="hero" style="padding-bottom:16px"><div class="wrap">
<span class="kicker">{'Free · nothing uploaded' if lang == 'en' else 'Gratuit · rien n’est envoyé'}</span>
<h1>{e(c['h1'])}</h1><p class="lead">{e(c['lead'])}</p></div></section>
<section style="padding-top:0"><div class="wrap"><div class="tool">
<p><label>{e(c['open'])} <input type="file" id="st-file" accept=".srt,.vtt,text/plain"></label></p>
<div class="two" style="gap:14px">
<textarea id="st-input" placeholder="1&#10;00:00:01,000 --> 00:00:03,500&#10;Hello world!"></textarea>
<textarea id="st-output" readonly></textarea></div>
<div class="toolbar">
<button class="btn primary" id="st-vtt" type="button">VTT</button>
<button class="btn primary" id="st-srt" type="button">SRT</button>
<label>{e(c['shift_label'])} <input type="number" step="0.1" id="st-shift" value="0" style="width:110px"></label>
<button class="btn ghost" id="st-do-shift" type="button">Shift</button>
<button class="btn ghost" id="st-text" type="button">Text</button>
<button class="btn ghost" id="st-copy" type="button">Copy</button>
<button class="btn ghost" id="st-dl" type="button">Download</button>
<span class="note" id="st-info" aria-live="polite"></span></div>
<div class="upsell">{c['upsell']}<div class="btn-row" style="margin-top:10px">
<a class="btn primary" href="{e(apify('auto-captions-video', 'subs-tool-' + lang))}" rel="sponsored noopener">AI Auto Captions →</a>
<a class="btn ghost" href="{e(apify('audio-to-text-ai', 'subs-tool-' + lang))}" rel="sponsored noopener">Audio &amp; Video to Text →</a></div></div>
</div></div></section>
<section><div class="wrap"><h2>FAQ</h2>{faq}</div></section>
<script src="{asset('static/subtitles.js')}" defer></script>
""" + footer(lang)
        write(c["path"], body)


def extras() -> None:
    lines = [f"# {SITE['name']}", "", f"> {SITE['tagline']} Robots run on Apify: one click, HTTP API, n8n, Make, or as MCP tools "
             f"for AI agents (https://mcp.apify.com?tools={USER}/<robot>). Agents can pay per run (x402, Skyfire).", "",
             "## Robots", ""]
    for p in PRODUCTS:
        lines.append(f"- [{p['name']}]({absurl(p['slug'] + '/')}): {p['description']} Price: {p['price']}. "
                     f"Apify Actor: `{USER}/{p['slug']}` (https://apify.com/{USER}/{p['slug']})")
    lines += ["", "## Free tools", "",
              f"- [PDF to text & Markdown converter]({absurl(PDFTOOL['en']['path'])}): {PDFTOOL['en']['desc']}",
              f"- [Fake citation checker]({absurl(CITATION['en']['path'])}): {CITATION['en']['desc']}",
              f"- [SRT/VTT converter]({absurl(SUBS['en']['path'])}): {SUBS['en']['desc']}", ""]
    (OUT / "llms.txt").write_text("\n".join(lines), encoding="utf-8")

    paths = [""] + [p["slug"] + "/" for p in PRODUCTS] + ["tools/", "fr/", CITATION["en"]["path"], CITATION["fr"]["path"],
                                                           SUBS["en"]["path"], SUBS["fr"]["path"],
                                                           PDFTOOL["en"]["path"], PDFTOOL["fr"]["path"]]
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    sm += [f"<url><loc>{e(absurl(p))}</loc><lastmod>{TODAY}</lastmod></url>" for p in paths]
    sm.append("</urlset>")
    (OUT / "sitemap.xml").write_text("\n".join(sm) + "\n", encoding="utf-8")
    (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {absurl('sitemap.xml')}\n", encoding="utf-8")
    (OUT / ".nojekyll").write_text("", encoding="utf-8")
    nf = head("Page not found | " + SITE["name"], "Page not found.", "404.html") + nav() + f"""
<section class="hero"><div class="wrap"><h1>Page not found</h1><p class="lead">This page does not exist (anymore).</p>
<a class="btn primary" href="{url('')}">Back to the robots</a></div></section>""" + footer()
    (OUT / "404.html").write_text(nf.replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'),
                                  encoding="utf-8")


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    shutil.copytree(ROOT / "static", OUT / "static")
    home()
    for p in PRODUCTS:
        product_page(p)
    tools_index()
    citation_pages()
    subtitle_pages()
    pdf_pages()
    extras()
    n = sum(1 for _ in OUT.rglob("*.html"))
    print(f"Site built: {n} pages in {OUT} (base {SITE['base_url']}, affiliate {'on' if SITE['affiliate_code'] else 'off'}, "
          f"stats for {len(STATS)} robots)")


if __name__ == "__main__":
    main()
