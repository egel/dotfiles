#!/usr/bin/env node
/**
 * Validates every *.json and *.jsonc file under the configuration and scripts
 * folders.
 *
 * Parsing is done with the same jsonc-parser that VS Code uses, so plain JSON
 * is validated strictly while JSONC files are allowed to contain comments and
 * trailing commas. The script fails with a non-zero exit code when any file
 * cannot be parsed.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { parse, printParseErrorCode } from 'jsonc-parser';

const ROOTS = ['configuration', 'scripts'];
const EXTENSIONS = new Set(['.json', '.jsonc']);

// Vendored Vim plugins ship their own JSON files (including intentionally
// broken test fixtures), and undodir holds binary undo data that just happens
// to end in .json. None of that is ours to lint.
const EXCLUDED_DIRS = ['configuration/.vim/plugged', 'configuration/.vim/undodir'];

function isExcluded(fullPath) {
  return EXCLUDED_DIRS.some(dir => fullPath === dir || fullPath.startsWith(`${dir}/`));
}

async function collectFiles(dir, files = []) {
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!isExcluded(fullPath)) await collectFiles(fullPath, files);
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      files.push(fullPath);
    }
  }
  return files;
}

const files = (await Promise.all(ROOTS.map(root => collectFiles(root, [], root)))).flat();

if (files.length === 0) {
  console.log(`No .json or .jsonc files found in ${ROOTS.join(' and ')}, nothing to lint.`);
  process.exit(0);
}

let failed = false;

for (const file of files) {
  const contents = await readFile(file, 'utf8');
  const errors = [];
  parse(contents, errors, { allowTrailingComma: true });

  if (errors.length > 0) {
    failed = true;
    for (const error of errors) {
      const line = contents.slice(0, error.offset).split('\n').length;
      console.error(`✖ ${file}:${line} - ${printParseErrorCode(error.error)} at offset ${error.offset}`);
    }
  } else {
    console.log(`✔ ${file}`);
  }
}

if (failed) {
  console.error('\nJSON linting failed.');
  process.exit(1);
}

console.log(`\nAll ${files.length} JSON/JSONC file(s) are valid.`);
