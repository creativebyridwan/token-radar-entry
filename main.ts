// Token Radar — the entry program (Node 22, standard library only).
//
// Reads the sealed DefiLlama snapshot, scores every pre-token protocol with
// the radar-2 model in lib/model.ts, and writes the whole entry into the
// output directory:
//
//   <out>/board.json        the ranked board (178 rows, farm plan each)
//   <out>/dashboard/        the static page (index.html, app.css, app.js, data.js)
//   <out>/screenshots/      the three dashboard screenshots
//   <out>/dossier.json      the judge's dossier, via vendor/makefun-board.ts
//
// Run it from the repository root:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
//
// In the grader's container the snapshot is /input/snapshot.json and the
// output directory is /output (MAKEFUN_OUTPUT_DIR). The program is
// deterministic: two runs on the same snapshot write byte-identical output.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** The output directory: MAKEFUN_OUTPUT_DIR, else /output. */
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** A --name <value> argument, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory>\n`);
  process.exit(1);
}

const raw = readFileSync(inputFile, 'utf8');
const snapshot = parseSnapshot(JSON.parse(raw));
const build = buildBoard(snapshot);

mkdirSync(outDir, { recursive: true });
mkdirSync(join(outDir, 'dashboard'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });

// The ranked board.
const board = {
  as_of: build.asOf,
  source: build.source,
  floor_usd: build.floorUsd,
  rows: build.rows,
};
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify(board, null, 2)}\n`, 'utf8');

// The dashboard: its own files, plus the data script built from the board.
for (const file of ['index.html', 'app.css', 'app.js']) {
  copyFileSync(join(repoRoot, 'dashboard', file), join(outDir, 'dashboard', file));
}
writeFileSync(join(outDir, 'dashboard', 'data.js'), dataScript(build), 'utf8');

// The screenshots, as they are.
for (const file of readdirSync(join(repoRoot, 'screenshots'))) {
  copyFileSync(join(repoRoot, 'screenshots', file), join(outDir, 'screenshots', file));
}

// The judge's dossier, byte for byte what the scorer recomputes.
writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, { text_max_bytes: 65_536 }));

const top = build.rows.slice(0, 3);
process.stdout.write(
  `token radar: ${build.rows.length} rows, ${build.calibration.length} calibration protocols, ` +
    `snapshot ${build.asOf}\n` +
    top.map((row) => `  #${row.rank} ${row.name}: $${row.implied_value_usd.toLocaleString('en-US')}`).join('\n') +
    `\nwrote ${outDir}\n`,
);
