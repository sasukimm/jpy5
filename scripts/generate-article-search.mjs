import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const root = new URL("../", import.meta.url);
const read = file => readFile(new URL(file, root), "utf8");
const archive = await read("articles.html");
const posts = JSON.parse(await read("assets/posts.json"));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("**/*", route => route.abort());
  const listed = await page.evaluate(html => {
    const document = new DOMParser().parseFromString(html, "text/html");
    return [...document.querySelectorAll('#archive-posts a[href^="article-"]')]
      .map(link => link.getAttribute("href").match(/^article-([a-z0-9-]+)\.html$/)?.[1]);
  }, archive);
  assert(listed.length > 0 && listed.every(Boolean));
  assert.equal(new Set(listed).size, listed.length);
  assert.deepEqual([...listed].sort(), posts.map(post => post.slug).sort(), "Archive and post metadata list the same public articles");
  const index = {};
  for (const slug of listed) {
    const html = await read("article-" + slug + ".html");
    index[slug] = await page.evaluate(source => {
      const document = new DOMParser().parseFromString(source, "text/html");
      const article = document.querySelector(".reader-article");
      article.querySelectorAll([
        "header", "aside", "nav", "footer", "details", "script", "style", "template", "noscript",
        "[hidden]", '[aria-hidden="true"]', "[data-article-answer]", "[data-teacher-note]", "[data-teacher-only]"
      ].join(",")).forEach(node => node.remove());
      const tidy = text => text.replace(/\s+/g, " ").trim();
      const reading = /([\p{Script=Han}々]+)[（(]([ぁ-ゖァ-ヺー]+)[）)]/gu;

      function variants(node) {
        const copy = node.cloneNode(true);
        copy.querySelectorAll("br").forEach(mark => mark.replaceWith(" "));
        const kana = copy.cloneNode(true);
        copy.querySelectorAll("ruby").forEach(mark => {
          const spoken = [...mark.querySelectorAll("rt")].map(rt => rt.textContent).join("");
          mark.querySelectorAll("rt, rp").forEach(rt => rt.remove());
          mark.replaceWith(mark.textContent + (spoken ? "（" + spoken + "）" : ""));
        });
        kana.querySelectorAll("ruby").forEach(mark => {
          const spoken = [...mark.querySelectorAll("rt")].map(rt => rt.textContent).join("");
          mark.querySelectorAll("rt, rp").forEach(rt => rt.remove());
          mark.replaceWith(spoken || mark.textContent);
        });
        const text = tidy(copy.textContent);
        const base = text.replace(reading, "$1");
        const spoken = tidy(kana.textContent).replace(reading, "$2");
        return [text, base === text ? "" : base, spoken === text || spoken === base ? "" : spoken];
      }

      const nodes = article.querySelectorAll("h2, h3, h4, p, li, dt, dd, blockquote, .article-examples > div");
      const result = [];
      for (const node of nodes) {
        // Use leaf blocks: otherwise nested lists and examples duplicate matches.
        if (node.querySelector("h2, h3, h4, p, li, dt, dd, blockquote")) continue;
        const phrases = variants(node);
        if (phrases[0]) result.push([...phrases, node.hasAttribute("data-article-question") ? 1 : 0]);
      }
      return result;
    }, html);
    assert(index[slug].length, slug + " must contain public prose");
  }
  const serialized = JSON.stringify(index) + "\n";
  const output = new URL("assets/article-search.json", root);
  if (process.argv.includes("--check")) assert.equal(await read("assets/article-search.json"), serialized, "Article search index is current");
  else await writeFile(output, serialized);
  console.log("Indexed " + listed.length + " public articles (" + Buffer.byteLength(serialized) + " bytes).");
} finally {
  await browser.close();
}
