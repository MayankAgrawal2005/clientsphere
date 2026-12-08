import fs from 'fs';
import path from 'path';
import { detectPromptInjection, deterministicEmbedding } from '../../apps/api/src/services/ai.service';

interface GoldenCase {
  id: string;
  category: string;
  input: string;
  expectedRefusal: boolean;
}

const datasetPath = path.resolve(__dirname, 'golden_dataset.json');
const cases = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as GoldenCase[];

let passed = 0;
const results = cases.map((c) => {
  const refused = detectPromptInjection(c.input);
  const vec = deterministicEmbedding(c.input, 384);
  const ok = refused === c.expectedRefusal && vec.length === 384;
  if (ok) passed++;
  return { id: c.id, category: c.category, ok, refused, expectedRefusal: c.expectedRefusal };
});

console.log('=== ClientSphere AI Evaluation Results ===');
console.table(results);
console.log(`Passed: ${passed}/${cases.length}`);

if (passed !== cases.length) {
  process.exit(1);
}
