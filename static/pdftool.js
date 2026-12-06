/* Free PDF -> text / Markdown converter. Everything runs in the visitor's browser with pdf.js:
   the file is never uploaded. Layout logic lives in pdflayout.js (window.PdfLayout). */
import * as pdfjsLib from "./vendor/pdfjs/pdf.min.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.js", import.meta.url).href;
const CDN = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/";   // only for rare CJK fonts (character maps)
const L = window.PdfLayout;

const T = {
  en: {
    drop: "Drop your PDF here or click to choose", dropSub: "Several files at once are fine. Nothing is uploaded.",
    reading: "Reading", page: "page", of: "of", done: "Done", copy: "Copy", copied: "Copied!", download: "Download",
    stats: (s) => `${s.pages} page${s.pages > 1 ? "s" : ""} · ${s.words.toLocaleString()} words · ≈ ${s.tokens.toLocaleString()} AI tokens`,
    scanned: "This PDF looks scanned (pictures of pages, no text layer), so there is no text to extract. You need OCR:",
    notPdf: "This file is not a readable PDF.", password: "This PDF is password-protected. Enter the password:",
    wrongPassword: "Wrong password, try again.", unlock: "Unlock", empty: "Choose a PDF first.",
  },
  fr: {
    drop: "Déposez votre PDF ici ou cliquez pour le choisir", dropSub: "Plusieurs fichiers à la fois, c'est possible. Rien n'est envoyé.",
    reading: "Lecture", page: "page", of: "sur", done: "Terminé", copy: "Copier", copied: "Copié !", download: "Télécharger",
    stats: (s) => `${s.pages} page${s.pages > 1 ? "s" : ""} · ${s.words.toLocaleString("fr-FR")} mots · ≈ ${s.tokens.toLocaleString("fr-FR")} tokens IA`,
    scanned: "Ce PDF semble scanné (des images de pages, sans couche texte) : il n'y a pas de texte à extraire. Il faut de l'OCR :",
    notPdf: "Ce fichier n'est pas un PDF lisible.", password: "Ce PDF est protégé par un mot de passe. Saisissez-le :",
    wrongPassword: "Mot de passe incorrect, réessayez.", unlock: "Déverrouiller", empty: "Choisissez d'abord un PDF.",
  },
};

const lang = (document.documentElement.lang || "en").slice(0, 2);
const t = T[lang] || T.en;
const $ = (id) => document.getElementById(id);
const els = {
  drop: $("pt-drop"), file: $("pt-file"), range: $("pt-range"), headers: $("pt-headers"), markers: $("pt-markers"),
  formatMd: $("pt-md"), formatTxt: $("pt-txt"), progress: $("pt-progress"), status: $("pt-status"), out: $("pt-output"),
  copy: $("pt-copy"), dl: $("pt-download"), stats: $("pt-stats"), scan: $("pt-scan"), upsell: $("pt-upsell"),
  pwBox: $("pt-password"), pwInput: $("pt-password-input"), pwBtn: $("pt-password-btn"), pwLabel: $("pt-password-label"),
  results: $("pt-results"),
};
let converted = [];   // [{name, pages:[...layout pages], result}]
let lastFiles = [];   // kept so a new page range re-runs the conversion
let lastRange = "";
let runId = 0;        // a newer conversion cancels an older one still running

els.copy.textContent = t.copy;
els.dl.textContent = t.download;
els.pwBtn.textContent = t.unlock;
document.getElementById("pt-scan-text").textContent = t.scanned;

function track(event) {
  if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: event, event: true });
}

function setProgress(fraction, text) {
  els.progress.style.display = "block";
  els.progress.firstElementChild.style.width = Math.round(fraction * 100) + "%";
  els.status.textContent = text || "";
}

function askPassword(retry) {
  return new Promise((resolve) => {
    els.pwBox.style.display = "flex";
    els.pwLabel.textContent = retry ? t.wrongPassword : t.password;
    els.pwInput.value = "";
    els.pwInput.focus();
    const go = () => { els.pwBox.style.display = "none"; els.pwBtn.onclick = null; els.pwInput.onkeydown = null; resolve(els.pwInput.value); };
    els.pwBtn.onclick = go;
    els.pwInput.onkeydown = (e) => { if (e.key === "Enter") go(); };
  });
}

async function readPdf(file, index, total, my) {
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjsLib.getDocument({
    data, isEvalSupported: false, cMapUrl: CDN + "cmaps/", cMapPacked: true, standardFontDataUrl: CDN + "standard_fonts/",
  });
  task.onPassword = async (update, reason) => update(await askPassword(reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD));
  const pdf = await task.promise;
  const wanted = L.parseRange(els.range.value, pdf.numPages) || Array.from({ length: pdf.numPages }, (_, i) => i + 1);
  const pages = [];
  for (let k = 0; k < wanted.length; k++) {
    if (my !== runId) { try { await task.destroy(); } catch (e) { /* ignore */ } throw new Error("cancelled"); }
    const page = await pdf.getPage(wanted[k]);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    pages.push(L.page(content.items, { width: vp.width, height: vp.height }));
    page.cleanup();
    const prefix = total > 1 ? `${file.name} — ` : "";
    setProgress((index + (k + 1) / wanted.length) / total, `${prefix}${t.reading} ${t.page} ${wanted[k]} ${t.of} ${pdf.numPages}…`);
  }
  try { await task.destroy(); } catch (e) { /* already closed */ }
  return pages;
}

function render() {
  if (!converted.length) return;
  const md = els.formatMd.checked;
  const opts = { removeHeaders: els.headers.checked, pageMarkers: els.markers.checked };
  let out = "";
  const sum = { pages: 0, words: 0, tokens: 0, scanned: false };
  converted.forEach((c, i) => {
    c.result = L.document(c.pages, opts);
    if (converted.length > 1) out += (i ? "\n" : "") + (md ? `# ${c.name}\n\n` : `===== ${c.name} =====\n\n`);
    out += md ? c.result.markdown : c.result.text;
    sum.pages += c.result.stats.pages; sum.words += c.result.stats.words; sum.tokens += c.result.stats.tokens;
    sum.scanned = sum.scanned || c.result.stats.scanned;
  });
  els.out.value = out;
  els.stats.textContent = t.stats(sum);
  els.scan.style.display = sum.scanned ? "block" : "none";
  els.results.style.display = "block";
  els.upsell.style.display = "block";
}

async function handle(files) {
  files = Array.from(files || []).filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
  if (!files.length) { els.status.textContent = t.empty; return; }
  const my = ++runId;
  lastFiles = files;
  lastRange = els.range.value;
  els.status.textContent = "";
  const done = [];
  els.results.style.display = "none";
  for (let i = 0; i < files.length; i++) {
    try {
      done.push({ name: files[i].name, pages: await readPdf(files[i], i, files.length, my) });
    } catch (err) {
      if (my !== runId) return;     // replaced by a newer conversion
      console.error(err);
      els.status.textContent = `${files[i].name}: ${t.notPdf}`;
    }
  }
  if (my !== runId) return;
  converted = done;
  if (converted.length) {
    render();
    setProgress(1, t.done);
    track("pdf-to-text");
  }
}

els.file.addEventListener("change", async () => {
  const files = Array.from(els.file.files || []);
  els.file.value = "";            // choosing the same file again must work too
  await handle(files);
});
els.range.addEventListener("change", () => { if (lastFiles.length && els.range.value !== lastRange) handle(lastFiles); });
["dragenter", "dragover"].forEach((ev) => els.drop.addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => els.drop.addEventListener(ev, (e) => { e.preventDefault(); els.drop.classList.remove("over"); }));
els.drop.addEventListener("drop", (e) => handle(e.dataTransfer.files));
[els.formatMd, els.formatTxt, els.headers, els.markers].forEach((el) => el.addEventListener("change", render));
els.copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(els.out.value); } catch { els.out.select(); document.execCommand("copy"); }
  els.copy.textContent = t.copied;
  setTimeout(() => { els.copy.textContent = t.copy; }, 1500);
});
els.dl.addEventListener("click", () => {
  const md = els.formatMd.checked;
  const base = converted.length === 1 ? converted[0].name.replace(/\.pdf$/i, "") : "pdf-text";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([els.out.value], { type: md ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8" }));
  a.download = base + (md ? ".md" : ".txt");
  document.body.appendChild(a); a.click(); a.remove();
});
