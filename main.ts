// main.ts — Riverbank Cup entrypoint.
// Copies game/ and screenshots/ into the output directory and writes
// dossier.json with buildDossier from vendor/makefun-game.ts.
// Node 22+, standard library only. Deterministic: two runs write the
// same bytes (no timestamps, no randomness, files copied in sorted order).
//
// The output directory is MAKEFUN_OUTPUT_DIR, or /output by default.
// It only ever clears the entries *inside* the output directory: in the
// grading sandbox /output is a root-owned mount and the program runs as
// user 65534, so deleting the directory itself fails with EACCES.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Fail early with a plain message when the entry is incomplete, instead of
// letting buildDossier throw a cap error halfway through the hand-in.
const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');
if (!existsSync(join(gameDir, 'index.html'))) {
  throw new Error('game/index.html is missing; cannot hand in an entry without it');
}
const shotFiles = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((f) => !f.startsWith('.'))
  : [];
if (shotFiles.length < 3 || shotFiles.length > 4) {
  throw new Error(`screenshots/ must hold 3 or 4 images, found ${shotFiles.length}`);
}

// Make sure the output directory exists, then empty it entry by entry.
// Never remove outDir itself.
mkdirSync(outDir, { recursive: true });
for (const entry of readdirSync(outDir).sort()) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}

// Hand the game and its screenshots in.
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

// Write the dossier exactly as the kit's library builds it.
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);

// A one-line receipt on stdout: what went in and how big the dossier is.
// (Stdout only; nothing about the run lands in the output files, so the
// two runs stay byte-identical.)
const gameBytes = statSync(join(outDir, 'game')).isDirectory()
  ? readdirSync(join(outDir, 'game'), { recursive: true }).length
  : 0;
console.log(`riverbank-cup: ${gameBytes} game entries, ${shotFiles.length} screenshots, dossier ${dossier.length} bytes -> ${outDir}`);
