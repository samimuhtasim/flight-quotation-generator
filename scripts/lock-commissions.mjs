/**
 * Locks the airline commission sheet with a team password, for the public site.
 *
 *   node scripts/lock-commissions.mjs "path\to\Airline_Commission_Markup.xlsx"
 *
 * Reads the first sheet of the Excel file, asks for the password twice (it is never
 * shown, saved or sent anywhere) and writes src/data/commissions.locked.json. Only
 * that locked file belongs in the repository, never the Excel file.
 * Needs Node.js 22.18 or newer, which can load the two TypeScript files below directly.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { readCommissionSheet } from '../src/lib/commissionSheet.ts';
import { lock } from '../src/lib/lockbox.ts';

const OUTPUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'commissions.locked.json');
const MIN_PASSWORD = 12;

/* ------------------------------------------------------------------ zip */

/** The files inside a zip archive, which is what an .xlsx file is. */
export function readZip(buffer) {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('This is not an Excel (.xlsx) file.');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const files = new Map();
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('The Excel file is damaged.');
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + size);
    files.set(name, method === 8 ? inflateRawSync(data) : data);
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

/* ------------------------------------------------------------------ xlsx */

const unescapeXml = (text) => text
  .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** All text runs inside one piece of XML, joined. */
const textOf = (xml) => [...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((match) => unescapeXml(match[1])).join('');

const columnNumber = (reference) => [...reference.replace(/\d+/g, '')].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** The first sheet of a workbook as rows of cell values. */
export function readXlsxCells(buffer) {
  const files = readZip(buffer);
  const file = (name) => files.get(name)?.toString('utf8') ?? '';
  const workbook = file('xl/workbook.xml');
  const relations = file('xl/_rels/workbook.xml.rels');
  const firstSheet = /<(?:\w+:)?sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  const target = firstSheet && new RegExp(`<Relationship\\b[^>]*Id="${firstSheet}"[^>]*Target="([^"]+)"|<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${firstSheet}"`).exec(relations);
  const path = target ? (target[1] ?? target[2]) : 'worksheets/sheet1.xml';
  const sheet = file(path.startsWith('/') ? path.slice(1) : `xl/${path}`);
  if (!sheet) throw new Error('The first sheet could not be found in the Excel file.');
  const shared = [...file('xl/sharedStrings.xml').matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((match) => textOf(match[1]));

  const rows = [];
  for (const row of sheet.matchAll(/<(?:\w+:)?row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const cells = [];
    for (const cell of row[2].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const reference = /\br="([A-Z]+\d+)"/.exec(cell[1])?.[1];
      if (!reference) continue;
      const type = /\bt="(\w+)"/.exec(cell[1])?.[1];
      const body = cell[2] ?? '';
      const raw = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1];
      let value = null;
      if (type === 's' && raw !== undefined) value = shared[Number(raw)] ?? '';
      else if (type === 'inlineStr') value = textOf(body);
      else if (type === 'str' || type === 'b') value = raw === undefined ? '' : unescapeXml(raw);
      else if (raw !== undefined) value = Number(raw);
      cells[columnNumber(reference)] = value;
    }
    rows[Number(row[1]) - 1] = Array.from(cells, (value) => value ?? null);
  }
  return Array.from(rows, (row) => row ?? []);
}

/* -------------------------------------------------------------- password */

/** Reads a line without showing it. Stars stand in for each character. */
function askHidden(question) {
  return new Promise((resolve) => {
    const input = process.stdin;
    process.stdout.write(question);
    input.setRawMode?.(true);
    input.setEncoding('utf8');
    input.resume();
    let text = '';
    const finish = () => {
      input.off('data', onData);
      input.setRawMode?.(false);
      input.pause();
      process.stdout.write('\n');
      resolve(text);
    };
    function onData(chunk) {
      for (const character of chunk) {
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u0003') {
          process.stdout.write('\nStopped. Nothing was written.\n');
          process.exit(1);
        }
        if (character === '\u007f' || character === '\b') {
          if (text) {
            text = text.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }
        text += character;
        process.stdout.write('*');
      }
      return undefined;
    }
    input.on('data', onData);
  });
}

async function main() {
  const source = process.argv[2];
  if (!source) {
    console.log('Give the Excel file, for example:\n  node scripts/lock-commissions.mjs "C:\\Users\\you\\Downloads\\Commission.xlsx"');
    process.exit(1);
  }
  const list = readCommissionSheet(readXlsxCells(readFileSync(source)));
  console.log(`Read ${list.rows.length} airlines from the sheet.`);
  console.log(`Choose the team password. Use at least ${MIN_PASSWORD} characters, for example four unrelated words.`);
  for (;;) {
    const password = await askHidden('Team password: ');
    if (password.length < MIN_PASSWORD) {
      console.log(`That is shorter than ${MIN_PASSWORD} characters. Try again.`);
      continue;
    }
    if ((await askHidden('Type it again: ')) !== password) {
      console.log('The two did not match. Try again.');
      continue;
    }
    writeFileSync(OUTPUT, `${JSON.stringify(await lock(list, password), null, 2)}\n`);
    console.log(`Done. The locked list is in src/data/commissions.locked.json (${list.rows.length} airlines).`);
    console.log('Share the password only with people who share quotations.');
    process.exit(0);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Could not lock the list: ${error.message}`);
    process.exit(1);
  });
}
