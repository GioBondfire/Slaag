// Saves every request and response of the spike for the findings table and contract-test fixtures.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'evidence', 'raw');

export function save(experiment, label, data) {
  mkdirSync(root, { recursive: true });
  const file = join(root, `${new Date().toISOString().replace(/[:.]/g, '-')}_${experiment}_${label}.json`);
  writeFileSync(file, JSON.stringify(data, null, 2));
  return file;
}
