import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bibliographyPath = path.join(root, "_bibliography/papers.bib");
const previewsPath = path.join(root, "_data/publication_previews.json");
const imageFolder = path.join(root, "assets/img/publication_preview");
const previewPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:webp|png|jpe?g|gif)$/;

function bibliographyEntries(source) {
  const entries = [];
  const startPattern = /@\w+\s*\{\s*([^,\s]+)\s*,/g;
  for (const match of source.matchAll(startPattern)) {
    const openingBrace = source.indexOf("{", match.index);
    let depth = 0;
    let end = -1;
    for (let index = openingBrace; index < source.length; index += 1) {
      if (source[index] === "{") depth += 1;
      if (source[index] === "}") depth -= 1;
      if (depth === 0) {
        end = index + 1;
        break;
      }
    }
    if (end < 0) throw new Error(`Unclosed BibTeX entry: ${match[1]}`);
    entries.push({ key: match[1], start: match.index, end });
    startPattern.lastIndex = end;
  }
  return entries;
}

export function updateBibliography(source, records) {
  if (!Array.isArray(records)) throw new Error("Publication preview data must contain a previews list.");
  const previews = new Map();
  for (const record of records) {
    if (!record?.key || !record?.preview) throw new Error("Every publication thumbnail needs a BibTeX key and image.");
    if (previews.has(record.key)) throw new Error(`Duplicate thumbnail key: ${record.key}`);
    if (!previewPattern.test(record.preview)) throw new Error(`Invalid thumbnail filename for ${record.key}: ${record.preview}`);
    previews.set(record.key, record.preview);
  }

  const entries = bibliographyEntries(source);
  const bibliographyKeys = new Set(entries.map((entry) => entry.key));
  for (const key of previews.keys()) {
    if (!bibliographyKeys.has(key)) throw new Error(`Thumbnail key does not exist in papers.bib: ${key}`);
  }
  for (const key of bibliographyKeys) {
    if (!previews.has(key)) throw new Error(`Publication has no thumbnail record: ${key}`);
  }

  let result = source;
  for (const entry of [...entries].reverse()) {
    const original = result.slice(entry.start, entry.end);
    const preview = previews.get(entry.key);
    let updated;
    if (/^\s*preview\s*=\s*\{[^}]*\},?\s*$/m.test(original)) {
      updated = original.replace(/^(\s*)preview\s*=\s*\{[^}]*\}(,?)\s*$/m, `$1preview      = {${preview}}$2`);
    } else {
      updated = original.replace(/\n\}$/, `\n  preview      = {${preview}},\n}`);
    }
    result = result.slice(0, entry.start) + updated + result.slice(entry.end);
  }
  return result;
}

async function main() {
  const [source, previewData] = await Promise.all([readFile(bibliographyPath, "utf8"), readFile(previewsPath, "utf8").then(JSON.parse)]);
  const records = previewData.previews;
  const updated = updateBibliography(source, records);
  for (const record of records) {
    if (!existsSync(path.join(imageFolder, record.preview))) {
      throw new Error(`Thumbnail file is missing for ${record.key}: ${record.preview}`);
    }
  }
  if (updated !== source) await writeFile(bibliographyPath, updated, "utf8");
  console.log(`Synchronized ${records.length} publication thumbnails.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
