// Farlight Survey hands itself in. The game is this directory's game/ folder: plain
// static files a desktop browser opens offline (game/index.html plus its ES modules,
// no library and no network request). This program copies game/ and screenshots/ to
// /output and writes /output/dossier.json, the summary the judge reads, with the
// vendored make.fun library in vendor/makefun-game.ts.
//
// Run it the way the grader does, or locally with MAKEFUN_OUTPUT_DIR standing in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps for this bounty. Only text_max_bytes shapes the dossier bytes;
// the rest make this program refuse exactly what the scorer would refuse, so a local
// run shows the problem first.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of quickChecks(out)) console.error(`  ${line}`);
  process.exitCode = 1;
}

/**
 * Plain-language hints for the refusals a local run is most likely to hit: a
 * screenshot count or size over the cap, a missing or oversized index.html, a game/
 * tree that grew too large. The library's own message above names the first refusal;
 * these lines help find the rest in one pass.
 */
function quickChecks(dir: string): string[] {
  const hints: string[] = [];
  const shotsDir = join(dir, 'screenshots');
  if (existsSync(shotsDir)) {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
    if (shots.length > 4) hints.push(`screenshots/ holds ${shots.length} files; the cap is 4.`);
    if (shots.length < 3) hints.push(`screenshots/ holds ${shots.length} files; an entry needs 3 or 4.`);
    for (const name of shots) {
      const bytes = statSync(join(shotsDir, name)).size;
      if (bytes > 262144) hints.push(`screenshots/${name} is ${bytes} bytes; the cap is 262144.`);
      if (!/\.(png|jpe?g)$/i.test(name)) hints.push(`screenshots/${name} is not a PNG or JPEG name.`);
    }
  } else {
    hints.push('screenshots/ is missing; an entry hands in 3 or 4 renders of its game.');
  }
  const indexPath = join(dir, 'game', 'index.html');
  if (!existsSync(indexPath)) {
    hints.push('game/index.html is missing.');
  } else {
    const bytes = statSync(indexPath).size;
    if (bytes > 1048576) hints.push(`game/index.html is ${bytes} bytes; the cap is 1048576.`);
  }
  return hints;
}
