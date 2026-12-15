// Checks the shared taxonomy file that the frontend and backend both read.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const taxonomy = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../taxonomy/clothing.json'), 'utf8'),
);

const assertUniqueList = (values, where) => {
  assert.ok(Array.isArray(values) && values.length > 0, `${where} must be a non-empty list`);
  for (const value of values) {
    assert.equal(typeof value, 'string', `${where} values must be strings`);
    assert.equal(value, value.trim(), `${where} value "${value}" has extra spaces`);
    assert.ok(value.length > 0, `${where} has an empty value`);
  }
  assert.equal(new Set(values).size, values.length, `${where} has duplicate values`);
};
const assertLowercase = (values, where) =>
  values.forEach((value) => assert.equal(value, value.toLowerCase(), `${where}: "${value}"`));

assert.deepEqual(Object.keys(taxonomy), [
  'version',
  'colors',
  'styles',
  'seasons',
  'attributes',
  'categories',
]);
assert.equal(taxonomy.version, 1);

for (const key of ['colors', 'styles', 'seasons']) {
  assertUniqueList(taxonomy[key], key);
  assertLowercase(taxonomy[key], key);
}
assert.equal(taxonomy.colors.length, 15);
assert.equal(taxonomy.styles.length, 15);
assert.deepEqual(taxonomy.seasons, ['spring', 'summer', 'fall', 'winter', 'all year']);

const attributeKeys = Object.keys(taxonomy.attributes);
assert.deepEqual(attributeKeys, [
  'pattern',
  'fit',
  'item_length',
  'sleeve_length',
  'rise',
  'heel_height',
  'boot_length',
  'bag_size',
]);

assert.deepEqual(
  taxonomy.categories.map(({ id, label }) => [id, label]),
  [
    ['tops', 'Tops'],
    ['bottoms', 'Bottoms'],
    ['dresses', 'Dresses & Jumpsuits'],
    ['knitwear', 'Knitwear & Sweatshirts'],
    ['jackets-coats', 'Jackets & Coats'],
    ['shoes', 'Shoes'],
    ['bags', 'Bags'],
    ['accessories', 'Accessories'],
  ],
);

let typeCount = 0;
const usedAttributes = new Set();
for (const category of taxonomy.categories) {
  const names = category.types.map(({ name }) => name);
  assertUniqueList(names, `${category.id} types`);
  assert.equal(
    new Set(names.map((name) => name.toLowerCase())).size,
    names.length,
    `${category.id} type names must differ by more than case`,
  );
  assert.equal(names.at(-1), 'Other', `${category.id} must end with Other`);
  for (const type of category.types) {
    typeCount += 1;
    assert.ok(
      Object.keys(type).every((key) => ['name', 'description', 'attributes'].includes(key)),
      `${category.id} / ${type.name} has unknown fields`,
    );
    for (const [attribute, values] of Object.entries(type.attributes)) {
      assert.ok(attributeKeys.includes(attribute), `${type.name}: unknown attribute ${attribute}`);
      assertUniqueList(values, `${category.id} / ${type.name} / ${attribute}`);
      assertLowercase(values, `${category.id} / ${type.name} / ${attribute}`);
      usedAttributes.add(attribute);
    }
  }
}
assert.equal(typeCount, 48);
assert.deepEqual([...usedAttributes].sort(), [...attributeKeys].sort());

// Display swatches must cover exactly the shared colors.
const wardrobeSource = fs.readFileSync(path.resolve(__dirname, '../src/lib/wardrobe.ts'), 'utf8');
const hexBlock = wardrobeSource.match(/COLOR_HEX[^{]*\{([^}]*)\}/);
assert.ok(hexBlock, 'COLOR_HEX was not found in wardrobe.ts');
assert.deepEqual(
  [...hexBlock[1].matchAll(/^\s*'?([a-z ]+)'?:/gm)].map((match) => match[1]),
  taxonomy.colors,
);
