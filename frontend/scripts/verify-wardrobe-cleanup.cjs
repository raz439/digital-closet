// Focused checks for the persistent wardrobe taxonomy cleanup: existing items,
// imported wardrobes, preservation of valid data and idempotency.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function('require', 'module', 'exports', code)(
    (id) =>
      id.endsWith('.json')
        ? { __esModule: true, default: require(path.resolve(path.dirname(file), id)) }
        : id.startsWith('.')
          ? load(path.resolve(path.dirname(file), id + '.ts'))
          : require(id),
    module,
    module.exports,
  );
  return module.exports;
}
const t = load('src/lib/wardrobe.ts');

const OBSOLETE = [
  'shoulder_neck_style',
  'shoulderNeckStyle',
  'texture_material',
  'textureMaterial',
  'shoe_type',
  'legacy_top_attributes',
  'legacy_bottom_attributes',
  'legacy_dress_attributes',
  'legacy_shoe_attributes',
  'legacy_bag_attributes',
  'legacy_accessory_attributes',
  'legacy_jackets_attributes',
  'legacy_knitwear_attributes',
];
const assertNoObsolete = (item) => {
  for (const key of OBSOLETE) assert.equal(key in item, false, `${item.id} still has ${key}`);
};
const identity = (overrides) => ({
  user_id: null,
  name: 'Piece',
  brand: 'Brand',
  notes: 'Keep me',
  favorite: true,
  created_at: '2026-11-01T00:00:00.000Z',
  image_url: 'idb://img-' + overrides.id,
  original_image_url: 'idb://orig-' + overrides.id,
  high_quality_cutout_url: 'idb://hq-' + overrides.id,
  background_removal_mode: 'preserve_texture',
  has_image: true,
  product_url: 'https://example.com/item',
  color: 'black',
  colors: ['black', 'white'],
  style: ['casual'],
  season: ['summer'],
  ...overrides,
});

// A stored wardrobe that mixes valid data, obsolete fields, old aliases and invalid values.
const dirty = [
  identity({
    id: 'top-1',
    category: 'tops',
    sub_category: 'Halter Top',
    pattern: 'printed',
    fit: 'fitted',
    item_length: 'regular',
    shoulder_neck_style: 'halter',
    texture_material: ['satin'],
    legacy_top_attributes: { sub_category: 'Halter Top' },
    rise: 'high rise',
  }),
  identity({
    id: 'jeans-1',
    category: 'bottoms',
    sub_category: 'Jeans',
    pattern: 'ripped',
    fit: 'wide-leg',
    item_length: 'full length',
    rise: 'high rise',
    textureMaterial: ['denim'],
  }),
  identity({
    id: 'shorts-1',
    category: 'bottoms',
    sub_category: 'Shorts',
    texture_material: ['denim'],
  }),
  identity({
    id: 'dress-1',
    category: 'dresses',
    sub_category: 'Dress',
    sleeve_length: 'one shoulder',
    shoulderNeckStyle: 'one shoulder',
    pattern: 'lace',
    item_length: 'midi',
    heel_height: 'high heel',
  }),
  identity({
    id: 'coat-1',
    category: 'outerwear',
    sub_category: 'Trench Coat',
    sleeve_length: 'long',
    legacy_jackets_attributes: { sub_category: 'Trench Coat' },
  }),
  identity({
    id: 'shoe-1',
    category: 'shoes',
    shoe_type: 'Ankle Boots',
    heel_height: 'low',
    boot_length: 'ankle',
    fit: 'regular',
    bag_size: 'large',
  }),
  identity({
    id: 'bag-1',
    category: 'bags',
    sub_category: 'Tote Bag',
    pattern: 'Solid',
    bag_size: 'medium',
    sleeve_length: 'long sleeve',
  }),
  identity({ id: 'acc-1', category: 'accessories', sub_category: 'Earrings', pattern: 'floral' }),
];
// Values that are valid and must survive byte-for-byte.
const clean = [
  identity({
    id: 'valid-knit',
    category: 'knitwear',
    sub_category: 'Other',
    fit: 'oversized',
    item_length: 'regular',
    sleeve_length: 'long sleeve',
    pattern: 'stripes',
  }),
  identity({
    id: 'valid-boots',
    category: 'shoes',
    sub_category: 'Boots',
    heel_height: 'mid heel',
    boot_length: 'knee high',
    pattern: 'solid',
  }),
];

// --- Existing-item cleanup through localStorage, writing only the items key.
const outfits = [
  {
    id: 'look-1',
    name: 'Look',
    outfit_items: [
      { id: 'oi-1', clothing_item_id: 'top-1', snapshot_image_ref: 'idb://look-top-1' },
      { id: 'oi-2', clothing_item_id: 'jeans-1' },
    ],
  },
];
const calendar = { '2026-12-15': 'look-1' };
const store = {
  wardrobe_items: JSON.stringify([...dirty, ...clean]),
  wardrobe_outfits: JSON.stringify(outfits),
  wardrobe_look_calendar: JSON.stringify(calendar),
  wardrobe_image_migration_v1: 'complete',
};
const writes = [];
global.localStorage = {
  getItem: (key) => (key in store ? store[key] : null),
  setItem: (key, value) => {
    writes.push(key);
    store[key] = value;
  },
};
const rawBefore = store.wardrobe_items;
const otherKeysBefore = JSON.stringify({ ...store, wardrobe_items: undefined });
const loaded = t.getLocalItems();
assert.deepEqual(
  writes,
  ['wardrobe_items_before_cleanup', 'wardrobe_items'],
  'cleanup backs up the raw wardrobe once, then writes the items key once',
);
assert.equal(store.wardrobe_items_before_cleanup, rawBefore, 'the backup is the untouched value');
assert.equal(
  JSON.stringify({ ...store, wardrobe_items: undefined, wardrobe_items_before_cleanup: undefined }),
  otherKeysBefore,
);
const persisted = JSON.parse(store.wardrobe_items);
assert.deepEqual(persisted, loaded);
assert.equal(persisted.length, dirty.length + clean.length);
const byId = Object.fromEntries(persisted.map((item) => [item.id, item]));
for (const item of persisted) assertNoObsolete(item);

assert.deepEqual(
  [byId['top-1'].sub_category, byId['top-1'].pattern, byId['top-1'].fit, byId['top-1'].rise],
  ['Tank Top', 'graphic / printed', 'slim', undefined],
);
assert.equal(byId['jeans-1'].pattern, undefined, 'ripped is removed');
assert.equal(byId['jeans-1'].fit, 'wide leg');
assert.equal(byId['jeans-1'].rise, 'high rise');
assert.deepEqual(
  [byId['shorts-1'].sub_category, byId['shorts-1'].item_length],
  ['Jeans', 'short'],
  'denim shorts mapping still applies before the texture is dropped',
);
assert.equal(byId['dress-1'].sleeve_length, undefined);
assert.equal(byId['dress-1'].pattern, undefined);
assert.equal(byId['dress-1'].heel_height, undefined);
assert.equal(byId['dress-1'].item_length, 'midi');
assert.deepEqual(
  [byId['coat-1'].category, byId['coat-1'].sub_category, byId['coat-1'].sleeve_length],
  ['jackets-coats', 'Coat', undefined], // Coats have no sleeve-length field.
);
assert.deepEqual(
  [
    byId['shoe-1'].sub_category,
    byId['shoe-1'].heel_height,
    byId['shoe-1'].boot_length,
    byId['shoe-1'].fit,
    byId['shoe-1'].bag_size,
  ],
  ['Boots', 'low heel', 'ankle', undefined, undefined],
);
assert.deepEqual(
  [byId['bag-1'].sub_category, byId['bag-1'].pattern, byId['bag-1'].bag_size],
  ['Handbag / Shoulder Bag', 'solid', 'medium'],
);
assert.equal(byId['bag-1'].sleeve_length, undefined);
assert.deepEqual([byId['acc-1'].sub_category, byId['acc-1'].pattern], ['Jewelry', undefined]);

// --- Valid-data preservation: identity, images, favorites and every valid attribute.
const PRESERVED = [
  'id',
  'user_id',
  'name',
  'brand',
  'notes',
  'favorite',
  'created_at',
  'image_url',
  'original_image_url',
  'high_quality_cutout_url',
  'background_removal_mode',
  'has_image',
  'product_url',
  'color',
  'colors',
  'style',
  'season',
];
for (const original of [...dirty, ...clean])
  for (const key of PRESERVED) assert.deepEqual(byId[original.id][key], original[key], key);
for (const original of clean) assert.deepEqual(byId[original.id], original);
assert.deepEqual(
  persisted.map((item) => item.id),
  [...dirty, ...clean].map((item) => item.id),
  'order and IDs are unchanged',
);
assert.deepEqual(JSON.parse(store.wardrobe_outfits), outfits);
assert.deepEqual(JSON.parse(store.wardrobe_look_calendar), calendar);

assert.equal(
  t.getValidBootLength('shoes', 'Boots', 'knee-high'),
  'knee high',
  'hyphenated lengths match their spaced option',
);

// --- Idempotency: a second read and a second cleanup change nothing.
const cleanSnapshot = store.wardrobe_items;
t.getLocalItems();
assert.deepEqual(writes, ['wardrobe_items_before_cleanup', 'wardrobe_items']);
assert.equal(store.wardrobe_items, cleanSnapshot);

// --- A later cleanup never overwrites the first backup.
store.wardrobe_items = rawBefore;
t.getLocalItems();
assert.equal(store.wardrobe_items_before_cleanup, rawBefore);
assert.deepEqual(writes, ['wardrobe_items_before_cleanup', 'wardrobe_items', 'wardrobe_items']);
store.wardrobe_items = cleanSnapshot;
writes.length = 2;
const again = t.cleanupWardrobeItems(persisted);
assert.equal(again.changed, false);
assert.deepEqual(again.items, persisted);
for (const item of persisted) assert.deepEqual(t.cleanupWardrobeItem(item), item);

// --- Writes cannot reintroduce obsolete fields or invalid values.
const added = t.addLocalItem({
  ...identity({ id: 'ignored' }),
  category: 'tops',
  sub_category: 'T-Shirt',
  pattern: 'ripped',
  shoulder_neck_style: 'crew',
  texture_material: ['cotton'],
});
assertNoObsolete(added);
assert.equal(added.pattern, undefined);
const updated = t.updateLocalItem('valid-knit', {
  textureMaterial: ['wool'],
  shoulder_neck_style: 'turtleneck',
  notes: 'Edited',
});
assertNoObsolete(updated);
assert.equal(updated.notes, 'Edited');
assert.equal(updated.fit, 'oversized');
t.saveLocalItems([{ ...updated, legacy_knitwear_attributes: { fit: 'x' }, texture_material: [] }]);
assertNoObsolete(JSON.parse(store.wardrobe_items)[0]);

// --- Import cleanup: a backup with obsolete data is cleaned before it is stored.
const backupItems = JSON.parse(JSON.stringify(dirty));
const imported = t.cleanupWardrobeItems(backupItems);
assert.equal(imported.changed, true);
assert.deepEqual(imported.items, persisted.slice(0, dirty.length));
assert.deepEqual(backupItems, dirty, 'cleanup does not mutate the imported objects');
const appSource = fs.readFileSync('src/App.tsx', 'utf8');
assert.match(
  appSource,
  /const normalizedItems = cleanupWardrobeItems\(importedItems as ClothingItem\[\]\)\.items;/,
  'the wardrobe import stores cleaned items',
);

// --- Unknown types in every category become Other; valid attributes for Other survive.
for (const [category, extra] of [
  ['tops', { fit: 'regular' }],
  ['bottoms', { fit: 'tailored', rise: 'high rise' }],
  ['dresses', { item_length: 'midi' }],
  ['knitwear', { fit: 'loose' }],
  ['jackets-coats', { fit: 'tailored' }],
  ['shoes', { heel_height: 'flat' }],
  ['bags', {}],
  ['accessories', {}],
]) {
  const cleaned = t.cleanupWardrobeItem(
    identity({ id: 'unknown-' + category, category, sub_category: 'Unlisted Thing', ...extra }),
  );
  assert.equal(cleaned.sub_category, 'Other', category);
  for (const [key, value] of Object.entries(extra)) assert.equal(cleaned[key], value, key);
}

// --- AI tagging never returns obsolete fields.
const ai = t.normalizeAITags({
  category: 'dresses',
  subCategory: 'dress',
  colors: ['black'],
  pattern: 'ripped',
  fit: '',
  sleeveLength: 'halter',
  itemLength: 'midi',
  style: '',
  season: '',
  shoulderNeckStyle: 'halter',
  textureMaterial: ['silk'],
});
assert.equal('shoulderNeckStyle' in ai, false);
assert.equal('textureMaterial' in ai, false);
assert.equal(ai.pattern, '');

// --- No obsolete identifiers remain in the app source.
const sourceFiles = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.tsx?$/.test(entry.name)) sourceFiles.push(full);
  }
};
walk('src');
for (const file of sourceFiles) {
  const text = fs.readFileSync(file, 'utf8');
  const allowed = file.endsWith(path.join('lib', 'wardrobe.ts')); // cleanup list only
  for (const name of ['shoulderNeckStyle', 'textureMaterial', 'getValidShoulderNeckStyle'])
    assert.equal(text.includes(name), allowed && !name.startsWith('get'), `${file}: ${name}`);
  assert.equal(/legacy_\w+_attributes\?:/.test(text), false, `${file}: legacy archive type`);
}

console.log(
  'PASS existing-item cleanup, import cleanup, valid-data preservation, idempotency, write/AI guards and source removal.',
);
