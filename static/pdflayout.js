/* PDF text layout engine: turns pdf.js text items into clean plain text or Markdown.
   Reading order with 2-column detection, paragraphs, headings by font size, bullet and numbered lists,
   simple tables, hyphenation repair, repeated header/footer and page-number removal, scanned-page detection.
   Pure functions: runs in the browser (window.PdfLayout) and in Node (module.exports) for tests. */
(function () {
  "use strict";

  var BULLET = /^\s*([•●◦▪▫‣⁃∙·–—\-\*➔➢►▸✓✔])\s+/;
  var NUMBERED = /^\s*((?:\d{1,3}|[a-zA-Z]|[ivxlcdmIVXLCDM]{1,5})[.)])\s+/;
  var PAGE_NUM = /^\s*(?:page|p\.|seite|página|pagina)?\s*[-–—(]?\s*\d{1,4}\s*(?:(?:\/|of|sur|de|von)\s*\d{1,4})?\s*[-–—)]?\s*$/i;

  function median(a) {
    if (!a.length) return 0;
    var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function round1(x) { return Math.round(x * 10) / 10; }

  /* ---------- 1. pdf.js items -> positioned fragments ---------- */
  function fragments(items) {
    var out = [];
    (items || []).forEach(function (it) {
      if (!it || typeof it.str !== "string" || !it.transform) return;
      var str = it.str.replace(/\u0000/g, "");
      if (!str.trim()) return;
      var t = it.transform;
      var size = Math.hypot(t[2], t[3]) || Math.abs(t[3]) || it.height || 10;
      if (Math.abs(t[1]) > Math.abs(t[0]) * 2) return;   // vertical / rotated text (margins, watermarks)
      var width = it.width || str.length * size * 0.5;
      out.push({ str: str, x: t[4], y: t[5], w: width, size: round1(size) });
    });
    return out;
  }

  /* ---------- 2. fragments -> lines (same baseline), sorted top to bottom ---------- */
  function buildLines(frags) {
    var sorted = frags.slice().sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var lines = [];
    sorted.forEach(function (f) {
      var line = null;
      for (var i = lines.length - 1; i >= 0 && i >= lines.length - 3; i--) {
        var l = lines[i];
        if (Math.abs(l.y - f.y) <= Math.max(1.5, 0.45 * Math.min(l.size, f.size))) { line = l; break; }
      }
      if (!line) { line = { y: f.y, size: f.size, items: [] }; lines.push(line); }
      line.items.push(f);
      line.size = Math.max(line.size, f.size);
    });
    lines.forEach(function (l) {
      l.items.sort(function (a, b) { return a.x - b.x; });
      l.x0 = l.items[0].x;
      var last = l.items[l.items.length - 1];
      l.x1 = Math.max.apply(null, l.items.map(function (f) { return f.x + f.w; }));
      l.right = last.x + last.w;
    });
    return lines;
  }

  /* ---------- 3. two-column pages: find a vertical gutter crossed by no text ---------- */
  function splitColumns(lines, pageWidth) {
    if (!pageWidth || lines.length < 8) return [lines];
    var lo = pageWidth * 0.3, hi = pageWidth * 0.7, step = 2, best = null;
    for (var g = lo; g <= hi; g += step) {
      var left = 0, right = 0, cross = 0;
      lines.forEach(function (l) {
        var crosses = l.items.some(function (f) { return f.x < g - 1 && f.x + f.w > g + 1; });
        if (crosses) { cross++; return; }
        if (l.items.some(function (f) { return f.x + f.w <= g; })) left++;
        if (l.items.some(function (f) { return f.x >= g; })) right++;
      });
      var ok = left >= 4 && right >= 4 && cross <= Math.max(2, 0.15 * lines.length);
      if (ok && (!best || cross < best.cross || (cross === best.cross && Math.abs(g - pageWidth / 2) < Math.abs(best.g - pageWidth / 2)))) {
        best = { g: g, cross: cross };
      }
    }
    if (!best) return [lines];
    var g = best.g, top = [], leftCol = [], rightCol = [], bottom = [];
    var colTop = -Infinity, colBottom = Infinity;
    lines.forEach(function (l) {
      if (!l.items.some(function (f) { return f.x < g - 1 && f.x + f.w > g + 1; })) {
        colTop = Math.max(colTop, l.y); colBottom = Math.min(colBottom, l.y);
      }
    });
    lines.forEach(function (l) {
      var crosses = l.items.some(function (f) { return f.x < g - 1 && f.x + f.w > g + 1; });
      if (crosses) { (l.y >= colTop ? top : bottom).push(l); return; }
      var L = l.items.filter(function (f) { return f.x + f.w <= g + 1; });
      var R = l.items.filter(function (f) { return f.x + f.w > g + 1; });
      if (L.length) leftCol.push(remake(l, L));
      if (R.length) rightCol.push(remake(l, R));
    });
    return [top, leftCol, rightCol, bottom].filter(function (c) { return c.length; });
  }
  function remake(l, items) {
    var last = items[items.length - 1];
    return { y: l.y, size: Math.max.apply(null, items.map(function (f) { return f.size; })), items: items,
             x0: items[0].x, x1: Math.max.apply(null, items.map(function (f) { return f.x + f.w; })), right: last.x + last.w };
  }

  /* ---------- 4. a line -> text (spaces from gaps) or table cells (big gaps) ---------- */
  function lineText(l) {
    var cells = [""], prev = null;
    l.items.forEach(function (f) {
      if (prev) {
        var gap = f.x - (prev.x + prev.w), unit = Math.max(prev.size, f.size);
        if (gap > 1.8 * unit) cells.push("");
        else if (gap > 0.12 * unit && !/\s$/.test(cells[cells.length - 1]) && !/^\s/.test(f.str)) cells[cells.length - 1] += " ";
      }
      cells[cells.length - 1] += f.str;
      prev = f;
    });
    cells = cells.map(function (c) { return c.replace(/\s+/g, " ").trim(); }).filter(Boolean);
    // narrower split: candidate table cells, confirmed later only if they line up with the next rows
    var segs = [], seg = null; prev = null;
    l.items.forEach(function (f) {
      var gap = prev ? f.x - (prev.x + prev.w) : Infinity, unit = prev ? Math.max(prev.size, f.size) : f.size;
      if (!seg || gap > 0.45 * unit) { seg = { x: f.x, text: "" }; segs.push(seg); }
      else if (gap > 0.12 * unit && !/\s$/.test(seg.text) && !/^\s/.test(f.str)) seg.text += " ";
      seg.text += f.str;
      prev = f;
    });
    segs.forEach(function (s) { s.text = s.text.replace(/\s+/g, " ").trim(); });
    return { text: cells.join(" "), cells: cells, segs: segs.filter(function (s) { return s.text; }) };
  }

  /* ---------- page = columns -> lines with text ---------- */
  function page(items, viewport) {
    var frags = fragments(items);
    var vp = viewport || {};
    var lines = buildLines(frags);
    var cols = splitColumns(lines, vp.width);
    var out = [];
    cols.forEach(function (col, ci) {
      col.forEach(function (l, li) {
        var t = lineText(l);
        out.push({ text: t.text, cells: t.cells, segs: t.segs, size: l.size, y: l.y, x0: l.x0, x1: l.x1, col: ci, colStart: li === 0 });
      });
    });
    var chars = frags.reduce(function (n, f) { return n + f.str.length; }, 0);
    return { lines: out, height: vp.height || 0, width: vp.width || 0, chars: chars };
  }

  /* ---------- 5. document: headers/footers, body size, paragraphs, headings, lists, tables ---------- */
  function norm(s) { return s.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim(); }

  // headers and footers live in the top/bottom 10 % of the page (margins), never in the body text
  function inMargin(l, p) { return p.height ? (l.y > p.height * 0.9 || l.y < p.height * 0.1) : false; }

  function stripRepeated(pages, opts) {
    var n = pages.length;
    if (!opts.removeHeaders) return;
    pages.forEach(function (p) {
      p.lines = p.lines.filter(function (l) { return !(inMargin(l, p) && PAGE_NUM.test(l.text)); });
    });
    if (n < 3) return;
    var counts = {};
    pages.forEach(function (p) {
      var seen = {};
      p.lines.forEach(function (l) {
        if (!inMargin(l, p)) return;
        var k = norm(l.text);
        if (k && !seen[k]) { seen[k] = 1; counts[k] = (counts[k] || 0) + 1; }
      });
    });
    pages.forEach(function (p) {
      p.lines = p.lines.filter(function (l) {
        return !(inMargin(l, p) && counts[norm(l.text)] >= Math.max(3, Math.ceil(n * 0.5)));
      });
    });
  }

  function bodySize(pages) {
    var weight = {};
    pages.forEach(function (p) { p.lines.forEach(function (l) { weight[l.size] = (weight[l.size] || 0) + l.text.length; }); });
    var best = 0, bestW = -1;
    Object.keys(weight).forEach(function (k) { if (weight[k] > bestW) { bestW = weight[k]; best = +k; } });
    return best || 10;
  }

  function headingLevels(pages, body) {
    var sizes = {};
    pages.forEach(function (p) {
      p.lines.forEach(function (l) { if (l.size >= body * 1.15 && l.text.length <= 140) sizes[l.size] = 1; });
    });
    var list = Object.keys(sizes).map(Number).sort(function (a, b) { return b - a; });
    var map = {};
    list.forEach(function (s, i) { map[s] = Math.min(3, i + 1); });
    return map;
  }

  /* rows whose cells start at the same x positions as the next rows = a table (prose never lines up like that) */
  function markTables(lines) {
    var key = function (s) { return s.x / 3; };
    var listy = function (l) { return BULLET.test(l.text) || NUMBERED.test(l.text) || /^[\u2022\u25CF\u25E6\u25AA\u2023\u2043\u00B7\-\*\uF0B7\uF0A7]$|^\d{1,3}[.)]$/.test((l.segs[0] || {}).text || ""); };
    lines.forEach(function (l) { l.tab = null; });
    var i = 0;
    while (i < lines.length) {
      var l = lines[i];
      if (!l.segs || l.segs.length < 2 || listy(l)) { i++; continue; }
      var run = [i], xs = l.segs.map(key), j = i + 1;
      while (j < lines.length && lines[j].col === l.col && lines[j].segs && lines[j].segs.length >= 2 && !listy(lines[j])) {
        var ys = lines[j].segs.map(key);
        var common = ys.filter(function (k) { return xs.some(function (x) { return Math.abs(x - k) <= 1; }); }).length;
        if (common >= 2 && common >= Math.min(xs.length, ys.length) * 0.8) { run.push(j); j++; } else break;
      }
      if (run.length >= 2) run.forEach(function (k) { lines[k].tab = lines[k].segs.map(function (s) { return s.text; }); });
      i = run.length >= 2 ? j : i + 1;
    }
  }

  function joinLines(a, b) {
    if (/[A-Za-zÀ-ɏ]-$/.test(a) && /^[a-zà-ɏ]/.test(b)) return a.slice(0, -1) + b;   // hyphenation
    if (/­$/.test(a)) return a.slice(0, -1) + b;
    return a + " " + b;
  }

  function document(pagesIn, options) {
    var opts = Object.assign({ removeHeaders: true, pageMarkers: false, markdown: true }, options || {});
    var pages = pagesIn.map(function (p) { return { lines: p.lines.slice(), height: p.height, chars: p.chars }; });
    stripRepeated(pages, opts);
    var body = bodySize(pages), levels = headingLevels(pages, body);
    var blocks = [], spacing = [];
    pages.forEach(function (p) {
      for (var i = 1; i < p.lines.length; i++) {
        var d = p.lines[i - 1].y - p.lines[i].y;
        if (d > 0 && p.lines[i].col === p.lines[i - 1].col && Math.abs(p.lines[i].size - body) < 0.6) spacing.push(d);
      }
    });
    var lead = median(spacing) || body * 1.2;
    var scanned = 0;

    pages.forEach(function (p, pi) {
      markTables(p.lines);
      if ((p.chars || 0) < 15) scanned++;
      if (opts.pageMarkers) blocks.push({ type: "page", n: pi + 1 });
      var cur = null, prev = null, colWidths = {};
      p.lines.forEach(function (l) { colWidths[l.col] = Math.max(colWidths[l.col] || 0, l.x1 - l.x0); });
      function flush() { if (cur) blocks.push(cur); cur = null; }
      p.lines.forEach(function (l) {
        var text = l.text;
        var level = levels[l.size] && text.length <= 140 ? levels[l.size] : 0;
        var bullet = BULLET.exec(text), number = !bullet && NUMBERED.exec(text);
        var isTable = !!l.tab && !level;
        var gap = prev && prev.col === l.col ? prev.y - l.y : Infinity;
        var newPara = !prev || l.colStart && prev.col !== l.col || gap > lead * 1.45 || gap < 0 ||
          Math.abs(l.size - prev.size) > 0.6 || bullet || number || level || isTable ||
          (cur && cur.type === "table") || (cur && cur.type === "h") ||
          (prev && /[.!?:;»"”)]$/.test(prev.text) && prev.x1 - prev.x0 < (colWidths[prev.col] || 0) * 0.7) ||
          (prev && l.x0 - prev.x0 > body * 1.5 && /[.!?:]$/.test(prev.text));
        if (level) {
          if (cur && cur.type === "h" && cur.level === level && gap <= lead * 1.6) { cur.text += " " + text; prev = l; return; }
          flush(); cur = { type: "h", level: level, text: text };
        } else if (isTable) {
          if (cur && cur.type === "table" && gap <= lead * 3.5) cur.rows.push(l.tab);
          else { flush(); cur = { type: "table", rows: [l.tab] }; }
        } else if (bullet) {
          flush(); cur = { type: "li", text: text.replace(BULLET, "") };
        } else if (number) {
          flush(); cur = { type: "ol", mark: number[1], text: text.replace(NUMBERED, "") };
        } else if (newPara && !(cur && (cur.type === "li" || cur.type === "ol") && gap <= lead * 1.3 && l.x0 > prev.x0 - 1)) {
          flush(); cur = { type: "p", text: text };
        } else {
          if (!cur) cur = { type: "p", text: "" };
          cur.text = cur.text ? joinLines(cur.text, text) : text;
        }
        prev = l;
      });
      flush();
    });

    // a table needs at least 2 rows with the same number of cells, otherwise it is ordinary text
    blocks = blocks.map(function (b) {
      if (b.type !== "table") return b;
      var n = b.rows[0].length, regular = b.rows.length >= 2 && b.rows.filter(function (r) { return r.length === n; }).length >= b.rows.length * 0.6;
      return regular ? b : { type: "p", text: b.rows.map(function (r) { return r.join(" "); }).join(" ") };
    });
    // merge paragraphs split by a page break when the sentence clearly continues
    var merged = [];
    blocks.forEach(function (b) {
      var last = merged[merged.length - 1];
      if (b.type === "p" && last && last.type === "p" && !/[.!?:;»"”)]$/.test(last.text) && /^[a-zà-ɏ]/.test(b.text) && !opts.pageMarkers) {
        last.text = joinLines(last.text, b.text);
      } else merged.push(b);
    });
    blocks = merged;

    var md = [], txt = [];
    blocks.forEach(function (b) {
      if (b.type === "page") { md.push("<!-- page " + b.n + " -->"); txt.push("--- Page " + b.n + " ---"); return; }
      if (b.type === "h") { md.push(new Array(b.level + 1).join("#") + " " + b.text); txt.push(b.text); return; }
      if (b.type === "li") { md.push("- " + b.text); txt.push("• " + b.text); return; }
      if (b.type === "ol") { md.push(b.mark.replace(")", ".") + " " + b.text); txt.push(b.mark + " " + b.text); return; }
      if (b.type === "table") {
        var width = Math.max.apply(null, b.rows.map(function (r) { return r.length; }));
        var rows = b.rows.map(function (r) { while (r.length < width) r = r.concat([""]); return r; });
        var esc = function (c) { return c.replace(/\|/g, "\\|"); };
        md.push(["| " + rows[0].map(esc).join(" | ") + " |", "|" + rows[0].map(function () { return " --- "; }).join("|") + "|"]
          .concat(rows.slice(1).map(function (r) { return "| " + r.map(esc).join(" | ") + " |"; })).join("\n"));
        txt.push(rows.map(function (r) { return r.join("\t"); }).join("\n"));
        return;
      }
      md.push(b.text); txt.push(b.text);
    });
    // lists: keep consecutive items together (single newline)
    function assemble(parts, isMd) {
      var out = "";
      parts.forEach(function (s, i) {
        if (i) {
          var a = parts[i - 1], listA = isMd ? /^(- |\d+\. |[a-zA-Z]\. )/.test(a) : /^(• |\S{1,4}[.)] )/.test(a);
          var listB = isMd ? /^(- |\d+\. |[a-zA-Z]\. )/.test(s) : /^(• |\S{1,4}[.)] )/.test(s);
          out += listA && listB ? "\n" : "\n\n";
        }
        out += s;
      });
      return out.trim() + "\n";
    }
    var markdown = assemble(md, true), text = assemble(txt, false);
    var words = (text.match(/\S+/g) || []).length;
    return {
      markdown: markdown, text: text,
      stats: { pages: pages.length, words: words, chars: text.length, tokens: Math.round(text.length / 4),
               scannedPages: scanned, scanned: pages.length > 0 && scanned / pages.length > 0.5 }
    };
  }

  /* page ranges like "1-3, 7, 10-" (1-based, inclusive) */
  function parseRange(spec, max) {
    if (!spec || !spec.trim()) return null;
    var set = {};
    spec.split(/[,;\s]+/).forEach(function (part) {
      var m = /^(\d*)\s*[-–]\s*(\d*)$/.exec(part), a, b;
      if (m) { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : max; }
      else if (/^\d+$/.test(part)) { a = b = +part; }
      else return;
      for (var i = Math.max(1, a); i <= Math.min(max, b); i++) set[i] = 1;
    });
    var out = Object.keys(set).map(Number).sort(function (x, y) { return x - y; });
    return out.length ? out : null;
  }

  var api = { page: page, document: document, parseRange: parseRange, _fragments: fragments, _buildLines: buildLines, _splitColumns: splitColumns };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.PdfLayout = api;
})();
