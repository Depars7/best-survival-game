// Emberwild — hand-in entrypoint (Node 22, standard library only).
//
// The game itself is plain static files under game/ (index.html + ES modules,
// no libraries, no network requests — a desktop browser opens it offline).
// This program hands it in: it copies game/ and screenshots/ from beside
// this file into the output directory and writes dossier.json there, the
// summary the judge reads, using the kit's vendored make.fun library.
//
// Run locally with MAKEFUN_OUTPUT_DIR standing in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// The grader runs it as `node main.ts` with /output already expected.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: text_max_bytes is the only one that shapes the
// dossier's bytes; the rest refuse an entry the scorer would refuse anyway
// (more than 4 screenshots, one over 256 KiB; game/ over 993 files or
// 48 MiB in all, or any path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function treeStats(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const d = stack.pop()!;
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) stack.push(p);
      else if (entry.isFile()) {
        files++;
        bytes += statSync(p).size;
      }
    }
  }
  return { files, bytes };
}

function main(): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  if (existsSync(join(repoRoot, 'screenshots'))) {
    cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  }
  // Fail fast with a plain message if there is nothing to show the judge:
  // buildDossier would refuse an empty screenshots/ anyway.
  const shotNames = readdirSync(join(outDir, 'screenshots')).filter((n) => !n.startsWith('.'));
  if (shotNames.length === 0) {
    console.error('emberwild: no dossier.json written — screenshots/ holds no image (the first by name is the cover)');
    process.exitCode = 1;
    return;
  }

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outDir, caps);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(diagnose(outDir, err));
    process.exitCode = 1;
    return;
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  const game = treeStats(join(outDir, 'game'));
  const shots = readdirSync(join(outDir, 'screenshots'))
    .filter((n) => !n.startsWith('.'))
    .sort();
  console.log(
    `emberwild: game/ ${game.files} files, ${game.bytes} bytes; ` +
      `screenshots/ ${shots.join(', ')}; dossier.json ${dossier.length} bytes`,
  );
}

// When buildDossier refuses, say plainly what is over which cap, so a local
// run shows it before anything is submitted. (buildDossier itself stops at
// its first refusal; this lists everything measurable at a glance.)
function diagnose(out: string, err: Error): string {
  const lines = [`emberwild: no dossier.json written — ${err.message}`];
  try {
    const game = treeStats(join(out, 'game'));
    lines.push(`  game/: ${game.files} files, ${game.bytes} bytes (caps: 993 files, 50331648 bytes)`);
    const index = join(out, 'game', 'index.html');
    lines.push(existsSync(index) ? `  game/index.html: ${statSync(index).size} bytes (cap 1048576)` : '  game/index.html: MISSING');
  } catch {
    lines.push('  game/: cannot be read');
  }
  try {
    for (const name of readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.')).sort()) {
      const size = statSync(join(out, 'screenshots', name)).size;
      lines.push(`  screenshots/${name}: ${size} bytes${size > 262144 ? ' — OVER the 262144 cap' : ''}`);
    }
  } catch {
    lines.push('  screenshots/: cannot be read');
  }
  return lines.join('\n');
}

main();
