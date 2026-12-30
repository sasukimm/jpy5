import { readdir, readFile, writeFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { buildHubActions } from "./study-navigation-template.mjs";

const check = process.argv.includes("--check");
const pages = (await readdir(".")).filter(path => path.endsWith(".html")).sort();
const differences = [];
const favicon = '<link rel="icon" href="assets/hiyori-favicon.svg" type="image/svg+xml">';
const themeBoot = '<script src="assets/site-theme.js"></script>';
const iconLink = /<link\b[^>]*\brel=["']icon["'][^>]*>/gi;
const hiyoriStyles = [
  '  <link rel="stylesheet" href="assets/hiyori.css">',
  '  <link rel="stylesheet" href="assets/hiyori-interior.css">'
];
const generatedActions = /    <!-- BEGIN LESSON ACTIONS -->[\s\S]+?    <!-- END LESSON ACTIONS -->\r?\n/;
const hubScript = '    <script src="assets/hiyori-hub.js" defer></script>';
const posts = JSON.parse(await readFile("assets/posts.json", "utf8"));
const primaryPost = {
  13: "lesson-13-tate-freshness",
  14: "lesson-14-dictogloss-reconstruction",
  15: "lesson-15-ant-reading",
};
const deckSource = await readFile("assets/hiyori-deck.js", "utf8");
const deckScope = { window: {} };
runInNewContext(deckSource, deckScope, { filename: "assets/hiyori-deck.js", timeout: 1000 });

async function grammarCardCatalog() {
  const catalog = {};
  for (const lesson of Object.keys(deckScope.window.HiyoriDeck)) {
    const page = await readFile(`chapter-${lesson}-flashcards.html`, "utf8");
    const scripts = [...page.matchAll(/src="(assets\/(?:data|ch\d+-data|grammar-study-[\d-]+)\.js)(?:\?[^\"]*)?"/g)];
    const scope = { window: {} };
    for (const [, file] of scripts) {
      runInNewContext(await readFile(file, "utf8"), scope, { filename: file, timeout: 1000 });
    }
    const { JPY5_DATA, JPY5GrammarStudy } = scope.window;
    catalog[lesson] = JPY5_DATA.patterns.map(pattern => [pattern.id,
      (JPY5GrammarStudy?.examples(pattern) ?? pattern.examples).length]);
  }
  return JSON.stringify(catalog).replaceAll("<", "\\u003c");
}
const cardCatalog = await grammarCardCatalog();

for (const path of pages) {
  const original = await readFile(path, "utf8");
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  if (!/<\/head>/i.test(original)) throw new Error(`Missing head in ${path}`);
  const icons = [...original.matchAll(iconLink)];
  if (icons.length > 1) throw new Error(`Multiple favicon links in ${path}`);
  let updated = icons.length ? original.replace(iconLink, favicon)
    : original.replace(/^([ \t]*)<\/head>/im, (closing, indent) => indent + "  " + favicon + newline + closing);
  updated = updated.replaceAll(themeBoot, "").replace(/<head>/i, "$&" + themeBoot);
  updated = updated.replace(/(<a class="brand" href="index\.html") aria-label="日本語 Year 5 首頁"/, '$1 title="返回首頁"');
  if (path === "index.html") {
    updated = updated.replace(/^    <script type="application\/json" id="hy-card-catalog">[^\n]*<\/script>\r?\n/m, "");
    updated = updated.replace(/^(    <script src="assets\/hiyori-home\.js" defer>)/m,
      '    <script type="application/json" id="hy-card-catalog">' + cardCatalog + '</script>' + newline + "$1");
  }
  if (path !== "index.html") {
    updated = updated.replace(/^[ \t]*<link rel="stylesheet" href="assets\/(?:hiyori(?:-interior|-listening)?\.css|vocabulary-(?:recall|context)\.css\?v=1)">\r?\n/gm, "");
    const styles = [...hiyoriStyles];
    if (path.endsWith("-textbook.html")) styles.push('  <link rel="stylesheet" href="assets/hiyori-listening.css">');
    if (path.endsWith("-vocabulary.html")) {
      styles.push(
        '  <link rel="stylesheet" href="assets/vocabulary-recall.css?v=1">',
        '  <link rel="stylesheet" href="assets/vocabulary-context.css?v=1">'
      );
    }
    updated = updated.replace(/^([ 	]*)<\/head>/im, (closing, indent) =>
      styles.map(link => indent + link).join(newline) + newline + closing);

    const lesson = path.match(/^chapter-(1[3-9]|20)\.html$/)?.[1];
    if (lesson) {
      updated = updated.replace(/^ +<script src="assets\/hiyori-hub\.js" defer><\/script>\r?\n/gm, "");
      updated = updated.replace(/^([ \t]*<\/head>)/im, hubScript + newline + "$1");
      updated = updated.replace(/(<strong data-progress="overall">[^<]*<\/strong><span>)(?:總進度|可評估進度|教材進度)(<\/span>)/, "$1教材覆蓋$2");
      updated = updated.replace(/^\s*<p>(?:可評估進度|教材進度)計算[^<]*<\/p>\r?\n/m, "");
      updated = updated.replace(generatedActions, "");
      const section = /^(    <section class="tool-section">)/m;
      if (!section.test(updated)) throw new Error(`Missing activity directory in ${path}`);
      const deck = deckScope.window.HiyoriDeck[lesson];
      const extension = posts.find(post => post.lesson === Number(lesson) && (!primaryPost[lesson] || post.slug === primaryPost[lesson]));
      updated = updated.replace(section, buildHubActions(Number(lesson), deck, extension).replaceAll("\n", newline) + "$1");
    }
  }
  if (updated === original) continue;
  differences.push(path);
  if (!check) await writeFile(path, updated);
}

if (check && differences.length) throw new Error(`Regenerate Hiyori theme, favicon, styles and lesson actions in ${differences.join(", ")}`);
console.log(check ? `Hiyori checked across ${pages.length} pages.` : `Updated ${differences.length} Hiyori pages.`);
