import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const parser = createRequire(import.meta.url)('next/dist/compiled/babel/parser');
type AstNode = Record<string, unknown>;
function visit(value: unknown, callback: (node: AstNode) => void) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) { value.forEach(child => visit(child, callback)); return; }
  const node = value as AstNode;
  callback(node);
  for (const [key, child] of Object.entries(node)) if (key !== 'loc' && key !== 'comments') visit(child, callback);
}
async function sources(directory: URL): Promise<URL[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? sources(new URL(`${entry.name}/`, directory)) : entry.name.endsWith('.tsx') ? [new URL(entry.name, directory)] : []))).flat();
}

// HTML falls back to an option's visible text as its value when value is absent.
// The Group B translator changes that text, so this is a form-data contract rather
// than a display snapshot: every option must keep a separate, stable machine value.
test('localized select and datalist labels cannot change submitted form values', async () => {
  const failures: string[] = [];
  for (const file of await sources(new URL('../src/', import.meta.url))) {
    const ast = parser.parse(await readFile(file, 'utf8'), { sourceType: 'module', plugins: ['jsx', 'typescript'] });
    visit(ast, node => {
      if (node.type !== 'JSXOpeningElement' || (node.name as AstNode)?.name !== 'option') return;
      const attributes = node.attributes as AstNode[];
      const hasValue = attributes.some(attribute => attribute.type === 'JSXAttribute' && (attribute.name as AstNode)?.name === 'value');
      if (!hasValue) failures.push(`${file.pathname}:${(node.loc as { start: { line: number } }).start.line}`);
    });
  }
  assert.deepEqual(failures, [], 'Native option values must not fall back to translated labels.');
});
