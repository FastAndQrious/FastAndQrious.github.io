/* Free SRT <-> VTT converter, time shifter and text extractor. Runs entirely in the browser. */
(function () {
  "use strict";
  var T = {
    en: { toVtt: "Convert to VTT", toSrt: "Convert to SRT", shift: "Shift timing", text: "Extract text", copy: "Copy",
          download: "Download", copied: "Copied!", empty: "Paste subtitles or open a file first.", cues: "{n} subtitles",
          bad: "No subtitle timings found. Lines must look like 00:00:01,000 --> 00:00:03,500" },
    fr: { toVtt: "Convertir en VTT", toSrt: "Convertir en SRT", shift: "Décaler", text: "Extraire le texte", copy: "Copier",
          download: "Télécharger", copied: "Copié !", empty: "Collez des sous-titres ou ouvrez un fichier.", cues: "{n} sous-titres",
          bad: "Aucun horodatage trouvé. Les lignes doivent ressembler à 00:00:01,000 --> 00:00:03,500" }
  };
  var TIME = /^\s*((?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)(.*)$/;

  function toMs(s) {
    var p = s.replace(",", ".").split(":"), sec = parseFloat(p.pop()), min = parseInt(p.pop() || "0", 10), h = parseInt(p.pop() || "0", 10);
    return Math.round(((h * 60 + min) * 60 + sec) * 1000);
  }
  function fmt(ms, sep) {
    ms = Math.max(0, Math.round(ms));
    var h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000), r = ms % 1000;
    function z(n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; }
    return z(h, 2) + ":" + z(m, 2) + ":" + z(s, 2) + sep + z(r, 3);
  }
  function parse(text) {
    var blocks = (text || "").replace(/\r/g, "").replace(/^﻿/, "").split(/\n\s*\n/), cues = [];
    blocks.forEach(function (b) {
      var lines = b.split("\n"), i = lines.findIndex(function (l) { return TIME.test(l); });
      if (i < 0) return;
      var m = TIME.exec(lines[i]);
      var body = lines.slice(i + 1).join("\n").trim();
      if (/^(NOTE|STYLE|REGION)\b/.test(lines[0])) return;
      cues.push({ start: toMs(m[1]), end: toMs(m[2]), text: body });
    });
    return cues;
  }
  function toSrt(cues) {
    return cues.map(function (c, k) {
      return (k + 1) + "\n" + fmt(c.start, ",") + " --> " + fmt(c.end, ",") + "\n" + c.text.replace(/<\/?(?:c|v|i|b|u)[^>]*>/g, function (t) {
        return /^<\/?[ibu]>$/.test(t) ? t : "";
      });
    }).join("\n\n") + "\n";
  }
  function toVtt(cues) {
    return "WEBVTT\n\n" + cues.map(function (c) { return fmt(c.start, ".") + " --> " + fmt(c.end, ".") + "\n" + c.text; }).join("\n\n") + "\n";
  }
  function shift(cues, ms) { return cues.map(function (c) { return { start: c.start + ms, end: c.end + ms, text: c.text }; }).filter(function (c) { return c.end > 0; }); }
  function plain(cues) {
    return cues.map(function (c) { return c.text.replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, "").replace(/\n/g, " "); }).join("\n") + "\n";
  }

  function init() {
    var lang = (document.documentElement.lang || "en").slice(0, 2), t = T[lang] || T.en;
    var $ = function (id) { return document.getElementById(id); };
    var input = $("st-input"), output = $("st-output"), info = $("st-info"), file = $("st-file"), secs = $("st-shift");
    if (!input) return;
    var lastExt = "srt", name = "subtitles";
    $("st-vtt").textContent = t.toVtt; $("st-srt").textContent = t.toSrt; $("st-do-shift").textContent = t.shift;
    $("st-text").textContent = t.text; $("st-copy").textContent = t.copy; $("st-dl").textContent = t.download;
    file.addEventListener("change", function () {
      var f = file.files[0]; if (!f) return;
      name = f.name.replace(/\.[^.]+$/, "");
      var rd = new FileReader(); rd.onload = function () { input.value = rd.result; }; rd.readAsText(f);
    });
    function run(fn, ext) {
      if (!input.value.trim()) { info.textContent = t.empty; return; }
      var cues = parse(input.value);
      if (!cues.length) { info.textContent = t.bad; return; }
      output.value = fn(cues); lastExt = ext;
      info.textContent = t.cues.replace("{n}", cues.length);
      if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: "subtitle-" + ext, event: true });
    }
    $("st-vtt").onclick = function () { run(toVtt, "vtt"); };
    $("st-srt").onclick = function () { run(toSrt, "srt"); };
    $("st-text").onclick = function () { run(plain, "txt"); };
    $("st-do-shift").onclick = function () {
      var ms = Math.round(parseFloat((secs.value || "0").replace(",", ".")) * 1000) || 0;
      var isVtt = /^﻿?WEBVTT/.test(input.value.trim());
      run(function (c) { return isVtt ? toVtt(shift(c, ms)) : toSrt(shift(c, ms)); }, isVtt ? "vtt" : "srt");
    };
    $("st-copy").onclick = function () {
      if (!output.value) return;
      (navigator.clipboard ? navigator.clipboard.writeText(output.value) : Promise.reject()).then(function () { info.textContent = t.copied; },
        function () { output.select(); document.execCommand("copy"); info.textContent = t.copied; });
    };
    $("st-dl").onclick = function () {
      if (!output.value) return;
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([output.value], { type: "text/plain;charset=utf-8" }));
      a.download = name + "." + lastExt; document.body.appendChild(a); a.click(); a.remove();
    };
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parse: parse, toSrt: toSrt, toVtt: toVtt, shift: shift, plain: plain, toMs: toMs, fmt: fmt };
  } else if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", init); } else { init(); }
})();
