#!/usr/bin/env node
/**
 * png-to-arcade — Convert a PNG image to a MakeCode Arcade img`` literal.
 *
 * Common sprite dimensions:
 *   • 16×16 — standard small sprite (player, enemy, item)
 *   • 32×32 — larger character or boss
 *   •  8×8  — tiny projectile, particle, UI icon
 *   • 16×16 tiles — default tilemap tile size
 *
 * Usage:
 *   ./png-to-arcade.mjs <input.png> [options]
 *
 * Options:
 *   -w, --width  <n>   Output width in pixels   (default: 16)
 *       --height <n>   Output height in pixels  (default: 16)
 *   -o, --out    <f>   Write to file instead of stdout
 *       --help         Show this help
 *
 * Examples:
 *   ./png-to-arcade.mjs knight.png                       # 16×16 to stdout
 *   ./png-to-arcade.mjs boss.png -w 32 --height 32       # 32×32 sprite
 *   ./png-to-arcade.mjs ship.png -w 24 --height 16 -o ship.ts
 *
 * Setup:
 *   npm install sharp
 *   chmod +x png-to-arcade.mjs
 */

import sharp from "sharp";
import { parseArgs } from "node:util";
import { writeFile } from "node:fs/promises";

// MakeCode Arcade 16-color palette (verified against official docs)
const PALETTE = [
  null,                // 0 transparent     #000000
  [0xff, 0xff, 0xff],  // 1 white           #ffffff
  [0xff, 0x21, 0x21],  // 2 red             #ff2121
  [0xff, 0x93, 0xc4],  // 3 pink            #ff93c4
  [0xff, 0x81, 0x35],  // 4 orange          #ff8135
  [0xff, 0xf6, 0x09],  // 5 yellow          #fff609
  [0x24, 0x9c, 0xa3],  // 6 teal            #249ca3
  [0x78, 0xdc, 0x52],  // 7 green           #78dc52
  [0x00, 0x3f, 0xad],  // 8 blue            #003fad
  [0x87, 0xf2, 0xff],  // 9 light blue      #87f2ff
  [0x8e, 0x2e, 0xc4],  // a purple          #8e2ec4
  [0xa4, 0x83, 0x9f],  // b mauve           #a4839f
  [0x5c, 0x40, 0x6c],  // c dark purple     #5c406c
  [0xe5, 0xcd, 0xc4],  // d tan             #e5cdc4
  [0x91, 0x46, 0x3d],  // e brown           #91463d
  [0x00, 0x00, 0x00],  // f black           #000000
];

const HEX = "0123456789abcdef";

function nearestPaletteIndex(r, g, b, a) {
  if (a < 128) return 0; // transparent
  let best = 1;
  let bestDist = Infinity;
  for (let i = 1; i < PALETTE.length; i++) {
    const [pr, pg, pb] = PALETTE[i];
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

async function pngToImgLiteral(inputPath, width, height) {
  const { data } = await sharp(inputPath)
    .resize(width, height, { kernel: "nearest" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      row.push(HEX[nearestPaletteIndex(data[i], data[i + 1], data[i + 2], data[i + 3])]);
    }
    rows.push(row.join(" "));
  }
  return "img`\n    " + rows.join("\n    ") + "\n`";
}

function printUsage() {
  process.stderr.write(`Usage: png-to-arcade <input.png> [options]

Options:
  -w, --width  <n>   Output width in pixels   (default: 16)
      --height <n>   Output height in pixels  (default: 16)
  -o, --out    <f>   Write to file instead of stdout
      --help         Show this help

Common sprite sizes: 8×8, 16×16, 32×32
`);
}

async function main() {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({
      options: {
        width:  { type: "string", short: "w", default: "16" },
        height: { type: "string", default: "16" },
        out:    { type: "string", short: "o" },
        help:   { type: "boolean" },
      },
      allowPositionals: true,
    }));
  } catch (err) {
    process.stderr.write(`error: ${err.message}\n\n`);
    printUsage();
    process.exit(2);
  }

  if (values.help) {
    printUsage();
    process.exit(0);
  }

  if (positionals.length === 0) {
    process.stderr.write("error: missing input PNG path\n\n");
    printUsage();
    process.exit(2);
  }

  const inputPath = positionals[0];
  const width = parseInt(values.width, 10);
  const height = parseInt(values.height, 10);

  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    process.stderr.write("error: width and height must be positive integers\n");
    process.exit(2);
  }

  try {
    const literal = await pngToImgLiteral(inputPath, width, height);
    if (values.out) {
      await writeFile(values.out, literal + "\n");
      process.stderr.write(`wrote ${values.out} (${width}×${height})\n`);
    } else {
      process.stdout.write(literal + "\n");
    }
  } catch (err) {
    process.stderr.write(`error: ${err.message}\n`);
    process.exit(1);
  }
}

main();
