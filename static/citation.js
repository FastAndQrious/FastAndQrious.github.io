/* Free fake-citation checker. Runs in the visitor's browser against public scholarly APIs
   (Crossref, OpenAlex). No data is sent to Vivi Datas. */
(function () {
  "use strict";
  var MAX_FREE = 15;
  var T = {
    en: {
      check: "Check references", checking: "Checking", empty: "Paste at least one reference.",
      limit: "The free checker handles the first " + MAX_FREE + " references. The full version checks unlimited references, PDFs and Word files.",
      ok: "Verified", partial: "Partial match: check the details", bad: "Not found: possibly fabricated",
      doiWrong: "This DOI belongs to another publication", doiMissing: "This DOI does not exist",
      retracted: "Verified, but this paper was RETRACTED", wrongYear: "Real work, but the year differs (cited {a}, record dated {b}): check it",
      found: "Closest real publication", suggestion: "Suggested reference", noMatch: "No matching publication in Crossref or OpenAlex.",
      sumOk: "verified", sumWarn: "to check", sumBad: "not found", err: "A database did not answer. Try again in a minute.",
      tooShort: "Too short to check"
    },
    fr: {
      check: "Vérifier les références", checking: "Vérification", empty: "Collez au moins une référence.",
      limit: "La version gratuite vérifie les " + MAX_FREE + " premières références. La version complète vérifie des bibliographies entières, des PDF et des fichiers Word.",
      ok: "Vérifiée", partial: "Correspondance partielle : vérifiez les détails", bad: "Introuvable : probablement inventée",
      doiWrong: "Ce DOI correspond à une autre publication", doiMissing: "Ce DOI n'existe pas",
      retracted: "Vérifiée, mais cet article a été RÉTRACTÉ", wrongYear: "Publication réelle, mais l'année diffère (citée {a}, notice datée de {b}) : à vérifier",
      found: "Publication réelle la plus proche", suggestion: "Référence corrigée", noMatch: "Aucune publication correspondante dans Crossref ou OpenAlex.",
      sumOk: "vérifiées", sumWarn: "à vérifier", sumBad: "introuvables", err: "Une base de données n'a pas répondu. Réessayez dans une minute.",
      tooShort: "Trop court pour être vérifié"
    }
  };
  var STOP = ("a an the of and or in on for to with by from at as is are be into via using its their our your " +
    "de des du la le les et en un une pour par sur au aux dans avec et/ou der die das und von zu im").split(" ");

  function norm(s) {
    return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/<[^>]+>/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function toks(s) {
    var out = {};
    norm(s).split(" ").forEach(function (w) { if (w.length > 1 && STOP.indexOf(w) < 0) out[w] = 1; });
    return Object.keys(out);
  }
  function contain(small, big) { // share of `small` tokens found in `big`
    var a = toks(small), b = toks(big); if (!a.length) return 0;
    var set = {}; b.forEach(function (w) { set[w] = 1; });
    return a.filter(function (w) { return set[w]; }).length / a.length;
  }
  function dice(x, y) {
    var a = toks(x), b = toks(y); if (!a.length || !b.length) return 0;
    var set = {}; b.forEach(function (w) { set[w] = 1; });
    var inter = a.filter(function (w) { return set[w]; }).length;
    return 2 * inter / (a.length + b.length);
  }

  function splitRefs(text) {
    text = (text || "").replace(/\r/g, "").trim();
    if (!text) return [];
    var lines = text.split("\n");
    var numbered = /^\s*(\[\d+\]|\d+[.)]|•|-|\*)\s+/;
    var blocks = [], cur = "";
    var useNumbers = lines.filter(function (l) { return numbered.test(l); }).length >= 2;
    lines.forEach(function (l) {
      if (!l.trim()) { if (cur) { blocks.push(cur); cur = ""; } return; }
      if (useNumbers && numbered.test(l)) { if (cur) blocks.push(cur); cur = l.replace(numbered, ""); }
      else if (!useNumbers && cur && /[.)]\s*$/.test(cur) && /^[A-ZÀ-ſ]/.test(l.trim()) && cur.length > 60) {
        blocks.push(cur); cur = l.trim();
      } else { cur = cur ? cur + " " + l.trim() : l.trim(); }
    });
    if (cur) blocks.push(cur);
    return blocks.map(function (b) { return b.replace(/\s+/g, " ").trim(); }).filter(function (b) { return b.length >= 12; });
  }

  function findDOI(s) {
    var m = /\b(10\.\d{4,9}\/[^\s"<>]+)/i.exec(s || "");
    if (!m) return null;
    var d = m[1];
    while (/[.,;:\]]$/.test(d) || (/\)$/.test(d) && (d.split("(").length < d.split(")").length))) d = d.slice(0, -1);
    return d;
  }
  function citedYear(s) {
    var m = /\((\d{4})[a-z]?\)/.exec(s) || /\b(19[5-9]\d|20[0-4]\d)\b/.exec(s);
    return m ? parseInt(m[1], 10) : null;
  }
  function guessTitle(s) {
    var q = /[“"«]\s*([^”"»]{12,300})\s*[”"»]/.exec(s);
    if (q) return q[1];
    var apa = /\(\d{4}[a-z]?\)\.?\s*([^.?!]{12,300}[.?!])/.exec(s);
    if (apa) return apa[1];
    var mla = /\.\s+([^.]{15,250})\.\s+[A-Z][^.]{2,80}[,.]\s*(?:vol|\d)/.exec(s);
    if (mla) return mla[1];
    return null;
  }
  function firstAuthorSurname(s) {
    var m = /^\s*([A-ZÀ-ſ][A-Za-zÀ-ſ'\-]+)\s*,/.exec(s) || /^\s*[A-Z]\.\s*(?:[A-Z]\.\s*)?([A-Z][A-Za-z'\-]+)/.exec(s);
    return m ? m[1] : null;
  }

  function apa(r) {
    var au = (r.authors || []).slice(0, 3).map(function (a) {
      var fam = a.family || a.name || "", giv = a.given || "";
      return giv ? fam + ", " + giv.split(/[\s\-]+/).filter(Boolean).map(function (g) { return g[0] + "."; }).join(" ") : fam;
    }).join(", ");
    if ((r.authors || []).length > 3) au += ", et al.";
    var out = (au ? au + " " : "") + "(" + (r.year || "n.d.") + "). " + (r.title || "") + ".";
    if (r.venue) out += " " + r.venue + ".";
    if (r.doi) out += " https://doi.org/" + r.doi;
    return out;
  }

  function fromCrossref(m) {
    var y = ((m.issued || m["published-print"] || m["published-online"] || {})["date-parts"] || [[null]])[0][0];
    var retracted = (m["updated-by"] || []).some(function (u) { return /retract/i.test(u.type || u["update-type"] || ""); }) ||
      /^\s*retract/i.test((m.title || [""])[0]);
    return { title: (m.title || [""])[0], authors: (m.author || []).map(function (a) { return { given: a.given, family: a.family || a.name }; }),
      year: y, venue: (m["container-title"] || [""])[0] || m.publisher || "", doi: m.DOI, retracted: retracted, src: "Crossref" };
  }
  function fromOpenAlex(w) {
    var doi = (w.doi || "").replace(/^https?:\/\/doi\.org\//i, "");
    return { title: w.display_name || w.title || "", year: w.publication_year,
      authors: (w.authorships || []).map(function (a) {
        var n = ((a.author || {}).display_name || "").split(" "); return { given: n.slice(0, -1).join(" "), family: n.slice(-1)[0] };
      }),
      venue: (((w.primary_location || {}).source) || {}).display_name || "", doi: doi || null, retracted: !!w.is_retracted, src: "OpenAlex" };
  }

  function getJSON(url) {
    return fetch(url, { headers: { Accept: "application/json" } }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }
  function mail() { var m = typeof window !== "undefined" && window.CC_MAILTO; return m ? "mailto=" + encodeURIComponent(m) : ""; }

  function lookupDOI(doi) {
    return getJSON("https://api.crossref.org/works/" + encodeURIComponent(doi) + "?" + mail()).then(function (j) {
      if (j && j.message) return fromCrossref(j.message);
      return getJSON("https://api.openalex.org/works/https://doi.org/" + encodeURIComponent(doi)).then(function (w) {
        return w ? fromOpenAlex(w) : null;
      }).catch(function () { return null; });
    });
  }
  function search(ref, title, year) {
    var q = ref.replace(/https?:\/\/\S+/g, " ").replace(/\b10\.\d{4,9}\/\S+/g, " ").slice(0, 400);
    var crF = year ? "&filter=from-pub-date:" + (year - 1) + ",until-pub-date:" + (year + 1) : "";
    var oaF = year ? "&filter=publication_year:" + (year - 1) + "-" + (year + 1) : "";
    var cr = getJSON("https://api.crossref.org/works?rows=5&select=DOI,title,author,issued,container-title,publisher,updated-by&query.bibliographic=" +
      encodeURIComponent(q) + crF + "&" + mail()).then(function (j) {
        return ((j && j.message && j.message.items) || []).map(fromCrossref);
      }).catch(function () { return []; });
    var oa = getJSON("https://api.openalex.org/works?per_page=5&select=doi,display_name,publication_year,authorships,primary_location,is_retracted&search=" +
      encodeURIComponent(norm(title || q).slice(0, 250)) + oaF).then(function (j) {
        return ((j && j.results) || []).map(fromOpenAlex);
      }).catch(function () { return []; });
    return Promise.all([oa, cr]).then(function (r) { return r[0].concat(r[1]); });
  }

  function score(ref, title, cand) {
    if (!cand || !cand.title) return 0;
    var s = title ? Math.max(dice(title, cand.title), 0.9 * contain(cand.title, ref) * Math.min(1, contain(title, cand.title) + 0.15))
                  : contain(cand.title, ref) * (toks(cand.title).length >= 3 ? 1 : 0.6);
    var y = citedYear(ref), sameYear = !!(y && cand.year && Math.abs(y - cand.year) <= 1);
    if (sameYear) s += 0.05;
    var sur = firstAuthorSurname(ref);
    if (sur && (cand.authors || []).some(function (a) { return norm(a.family) === norm(sur); })) s += 0.07;
    var th = Math.min(1, s);
    return { th: th, rank: th + (sameYear ? 0.15 : 0) + (cand.doi ? 0.001 : 0) };
  }
  function yearOk(year, rec) { return !year || !rec || !rec.year || Math.abs(year - rec.year) <= 1; }

  function checkOne(ref) {
    var doi = findDOI(ref), title = guessTitle(ref), year = citedYear(ref);
    if (toks(ref).length < 3 && !doi) return Promise.resolve({ ref: ref, level: "warn", key: "tooShort" });
    var viaDoi = doi ? lookupDOI(doi) : Promise.resolve(undefined);
    return viaDoi.then(function (rec) {
      if (doi && rec) {
        var sim = title ? dice(title, rec.title) : contain(rec.title, ref);
        var textual = toks(ref.replace(doi, "")).length >= 4;
        if (!textual || sim >= 0.5) return finish(ref, rec, year, rec.retracted ? "retracted" : null);
        return search(ref, title).then(function (cands) {
          var best = pick(ref, title, cands);
          return { ref: ref, level: "bad", key: "doiWrong", match: best.score >= 0.6 ? best.cand : rec, extra: rec };
        });
      }
      return search(ref, title).then(function (cands) {
        var best = pick(ref, title, cands);
        if (best.score >= 0.85 && !yearOk(year, best.cand)) {
          // Same title but another year: often a later reprint. Look again around the cited year.
          return search(ref, title, year).then(function (more) {
            var b2 = pick(ref, title, more);
            return (b2.score >= 0.85 && yearOk(year, b2.cand)) ? b2 : best;
          }, function () { return best; }).then(function (b) { return verdict(ref, doi, rec, year, b); });
        }
        return verdict(ref, doi, rec, year, best);
      });
    });
  }
  function verdict(ref, doi, rec, year, best) {
        if (doi && !rec && best.score < 0.85) return { ref: ref, level: "bad", key: "doiMissing", match: best.score >= 0.6 ? best.cand : null };
        if (best.score >= 0.85) return finish(ref, best.cand, year, best.cand.retracted ? "retracted" : null);
        if (best.score >= 0.6) return { ref: ref, level: "warn", key: "partial", match: best.cand };
        return { ref: ref, level: "bad", key: "bad", match: null };
  }
  function pick(ref, title, cands) {
    var best = { score: 0, rank: 0, cand: null };
    cands.forEach(function (c) { var s = score(ref, title, c); if (s.rank > best.rank) best = { score: s.th, rank: s.rank, cand: c }; });
    return best;
  }
  function finish(ref, rec, year, flag) {
    if (flag === "retracted") return { ref: ref, level: "bad", key: "retracted", match: rec };
    if (year && rec.year && Math.abs(year - rec.year) > 1) return { ref: ref, level: "warn", key: "wrongYear", match: rec, a: year, b: rec.year };
    return { ref: ref, level: "ok", key: "ok", match: rec };
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function render(box, res, t) {
    var label = t[res.key] || res.key;
    if (res.key === "wrongYear") label = label.replace("{a}", res.a).replace("{b}", res.b);
    var h = '<div class="res ' + res.level + '"><div class="verdict">' + esc(label) + '</div><div class="orig">' + esc(res.ref) + "</div>";
    if (res.match) {
      var m = res.match, link = m.doi ? "https://doi.org/" + m.doi : null;
      h += '<div class="fix"><b>' + esc(res.level === "ok" ? t.suggestion : t.found) + " :</b> " + esc(apa(m)) +
        (link ? ' <a href="' + esc(link) + '" target="_blank" rel="noopener">↗</a>' : "") + " <span class=\"note\">(" + esc(m.src) + ")</span></div>";
    } else if (res.level === "bad") {
      h += '<div class="note">' + esc(t.noMatch) + "</div>";
    }
    box.insertAdjacentHTML("beforeend", h + "</div>");
  }

  function init() {
    var lang = (document.documentElement.lang || "en").slice(0, 2), t = T[lang] || T.en;
    var input = document.getElementById("cc-input"), btn = document.getElementById("cc-run"),
      out = document.getElementById("cc-results"), bar = document.getElementById("cc-progress"),
      sum = document.getElementById("cc-summary"), up = document.getElementById("cc-upsell");
    if (!input || !btn) return;
    btn.textContent = t.check;
    btn.addEventListener("click", function () {
      var refs = splitRefs(input.value);
      out.innerHTML = ""; sum.innerHTML = "";
      if (!refs.length) { out.innerHTML = '<p class="note">' + esc(t.empty) + "</p>"; return; }
      var over = refs.length > MAX_FREE; refs = refs.slice(0, MAX_FREE);
      btn.disabled = true; bar.style.display = "block";
      var counts = { ok: 0, warn: 0, bad: 0 }, done = 0, i = 0, failed = false;
      function next() {
        if (i >= refs.length) return Promise.resolve();
        var ref = refs[i++];
        btn.textContent = t.checking + " " + i + "/" + refs.length + "…";
        return checkOne(ref).then(function (r) { counts[r.level]++; render(out, r, t); })
          .catch(function () { failed = true; render(out, { ref: ref, level: "warn", key: "err" }, t); counts.warn++; })
          .then(function () { done++; bar.firstElementChild.style.width = (100 * done / refs.length) + "%"; })
          .then(function () { return new Promise(function (ok) { setTimeout(ok, 150); }); })
          .then(next);
      }
      next().then(function () {
        btn.disabled = false; btn.textContent = t.check;
        sum.innerHTML = '<span class="pill ok">' + counts.ok + " " + esc(t.sumOk) + '</span><span class="pill warn">' + counts.warn + " " +
          esc(t.sumWarn) + '</span><span class="pill bad">' + counts.bad + " " + esc(t.sumBad) + "</span>";
        if (over) sum.insertAdjacentHTML("beforeend", '<p class="note">' + esc(t.limit) + "</p>");
        if (up) up.style.display = "block";
        if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: "citation-check", title: refs.length + " refs", event: true });
      });
    });
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { splitRefs: splitRefs, findDOI: findDOI, guessTitle: guessTitle, citedYear: citedYear, score: score,
      contain: contain, dice: dice, checkOne: checkOne, apa: apa, firstAuthorSurname: firstAuthorSurname };
  } else if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", init); } else { init(); }
})();
