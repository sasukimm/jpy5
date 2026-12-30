import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

export async function chooseListeningMode(page, mode) {
  const button = page.locator(`.listening-modes [data-mode="${mode}"]`);
  if (!await button.isVisible()) await page.locator(".listening-more > summary").click();
  await button.click();
}

export async function listeningReplayTargets(lesson, targets) {
  const window = {};
  const guide = new URL("../assets/hiyori-listening.js", import.meta.url);
  runInNewContext(await readFile(guide, "utf8"), { window });
  const { shortRangeFor } = window.HiyoriListening;
  return Array.from(targets, target => ({ ...target, ...shortRangeFor(lesson, target.id) }));
}
