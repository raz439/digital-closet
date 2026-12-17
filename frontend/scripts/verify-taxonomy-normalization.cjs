const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, overrides = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(
    fs.readFileSync(file, 'utf8').replaceAll('import.meta.env.DEV', 'false'),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  new Function('require', 'module', 'exports', code)(
    (id) =>
      overrides[id] ??
      (id.endsWith('.json')
        ? { __esModule: true, default: require(path.resolve(path.dirname(file), id)) }
        : id.startsWith('.')
          ? load(path.resolve(path.dirname(file), id + '.ts'), overrides)
          : require(id)),
    module,
    module.exports,
  );
  return module.exports;
}
const t = load('src/lib/wardrobe.ts');

const aliases = {
  belts: 'Belt',
  scarves: 'Scarf',
  shawl: 'Scarf',
  cap: 'Hat',
  'baseball-cap': 'Hat',
  beanie: 'Hat',
  'sun glasses': 'Sunglasses',
  shades: 'Sunglasses',
  jewellery: 'Jewelry',
  necklace: 'Jewelry',
  bracelets: 'Jewelry',
  earrings: 'Jewelry',
  rings: 'Jewelry',
  watches: 'Watch',
  wristwatch: 'Watch',
  wrist_watch: 'Watch',
  'hair accessory': 'Hair Accessories',
  'hair clip': 'Hair Accessories',
  headband: 'Hair Accessories',
  scrunchie: 'Hair Accessories',
  gloves: 'Gloves & Socks',
  socks: 'Gloves & Socks',
  'gloves and socks': 'Gloves & Socks',
  'Gloves&Socks': 'Gloves & Socks',
  'unknown accessory': 'Other',
};
const aiBase = {
  category: '',
  subCategory: '',
  colors: [],
  pattern: '',
  fit: '',
  sleeveLength: '',
  itemLength: '',
  style: '',
  season: '',
};
for (const [alias, type] of Object.entries(aliases)) {
  const original = {
    category: 'accessories',
    sub_category: ` ${alias.toUpperCase()} `,
    pattern: 'Solid',
  };
  const before = JSON.stringify(original);
  const normalized = t.normalizeAccessoriesItem(original);
  assert.equal(JSON.stringify(original), before);
  assert.equal(normalized.sub_category, type);
  assert.equal(normalized.pattern, ['Jewelry', 'Watch'].includes(type) ? undefined : 'solid');
  assert.equal(normalized.legacy_accessory_attributes, undefined);
  assert.deepEqual(t.normalizeAccessoriesItem(normalized), normalized);
  const ai = t.normalizeAITags({
    ...aiBase,
    category: 'accessories',
    subCategory: alias,
    pattern: 'solid',
  });
  assert.equal(ai.subCategory, type);
  assert.equal(ai.pattern, ['Jewelry', 'Watch'].includes(type) ? '' : 'solid');
}
for (const type of t.getTypeOptions('accessories')) {
  assert.equal(
    t.normalizeAccessoriesItem({ category: 'accessories', sub_category: type }).sub_category,
    type,
  );
}
assert.equal(
  t.normalizeAccessoriesItem({ category: 'accessories', sub_category: ' ' }).sub_category,
  undefined,
);
for (const category of t.CATEGORY_OPTIONS.filter((value) => value !== 'accessories')) {
  const item = { category, sub_category: 'cap', pattern: 'solid' };
  assert.equal(t.normalizeAccessoriesItem(item), item);
}
let stored = JSON.stringify([
  { id: 'accessory', category: 'accessories', sub_category: 'necklace', pattern: 'printed' },
]);
let writes = 0;
global.localStorage = {
  getItem: () => stored,
  setItem: (_, value) => {
    stored = value;
    writes++;
  },
};
const read = t.getLocalItems()[0];
assert.equal(writes, 1);
assert.equal(read.sub_category, 'Jewelry');
assert.equal(read.pattern, undefined);
t.getLocalItems();
assert.equal(writes, 1);
t.updateLocalItem('accessory', { notes: 'Updated' });
assert.equal(JSON.parse(stored)[0].sub_category, 'Jewelry');
assert.equal(JSON.parse(stored)[0].notes, 'Updated');

for (const category of t.CATEGORY_OPTIONS) {
  for (const type of t.getTypeOptions(category)) {
    const patterns = t.getPatternOptions(category, type);
    assert.equal(patterns.includes('printed'), false);
    assert.equal(patterns.includes('ripped'), false);
    assert.equal(new Set(patterns).size, patterns.length);
    assert.equal(t.getValidPattern(category, type, 'ripped'), '');
    for (const pattern of ['printed', 'graphic', 'geometric', ' GRAPHIC / PRINTED ']) {
      const expected = patterns.includes('graphic / printed') ? 'graphic / printed' : '';
      assert.equal(t.getValidPattern(category, type, pattern), expected);
      assert.equal(
        t.normalizeAITags({ ...aiBase, category, subCategory: type, pattern }).pattern,
        expected,
      );
    }
    assert.equal(
      t.normalizeAITags({ ...aiBase, category, subCategory: type, pattern: 'ripped' }).pattern,
      '',
    );
    for (const [alias, canonical] of Object.entries({
      half: 'short sleeve',
      'half sleeve': 'short sleeve',
      '3/4': 'long sleeve',
      '3/4 sleeve': 'long sleeve',
    })) {
      const expected = t.getSleeveOptions(category, type).includes(canonical) ? canonical : '';
      assert.equal(t.getValidSleeveLength(category, ` ${alias.toUpperCase()} `, type), expected);
      assert.equal(
        t.normalizeAITags({ ...aiBase, category, subCategory: type, sleeveLength: alias })
          .sleeveLength,
        expected,
      );
    }
    const ai = t.normalizeAITags({
      ...aiBase,
      category,
      subCategory: type,
      bootLength: ' ANKLE ',
      bagSize: ' LARGE ',
    });
    assert.equal(ai.bootLength, category === 'shoes' && type === 'Boots' ? 'ankle' : undefined);
    assert.equal(
      ai.bagSize,
      category === 'bags' && type === 'Handbag / Shoulder Bag' ? 'large' : undefined,
    );
    assert.deepEqual(t.normalizeAITags(ai), ai);
  }
}
for (const value of ['ankle', 'mid calf', 'knee high', 'over the knee', 'invalid', '']) {
  const ai = t.normalizeAITags({
    ...aiBase,
    category: 'shoes',
    subCategory: 'ankle boots',
    bootLength: value,
  });
  assert.equal(ai.bootLength, ['invalid', ''].includes(value) ? undefined : value);
}
for (const value of ['small', 'medium', 'large', 'invalid', '']) {
  const ai = t.normalizeAITags({
    ...aiBase,
    category: 'bags',
    subCategory: 'tote bag',
    bagSize: value,
  });
  assert.equal(ai.bagSize, ['invalid', ''].includes(value) ? undefined : value);
}
for (const category of ['', 'unknown']) {
  const ai = t.normalizeAITags({
    ...aiBase,
    category,
    subCategory: 'Boots',
    bootLength: 'ankle',
    bagSize: 'large',
  });
  assert.equal(ai.bootLength, undefined);
  assert.equal(ai.bagSize, undefined);
}
console.log(
  'PASS accessory aliases, one-time cleanup on read, all pattern/sleeve validators, and scoped optional AI tags.',
);
