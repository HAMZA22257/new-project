// يكتب توثيق OpenAPI إلى docs/openapi.json (نفس ما يعرضه GET /api/docs/openapi.json)
//   npm run openapi
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openApiDocument } from '../src/openapi.js';
import { closeDb } from '../src/db/index.js';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/openapi.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(openApiDocument(), null, 2));
console.log(`✔ OpenAPI written to ${out}`);
await closeDb();
