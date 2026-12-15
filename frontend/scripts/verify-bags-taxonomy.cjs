const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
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
const bagRules = load('src/lib/bagsTaxonomy.ts');
assert.deepEqual(bagRules.BAG_SIZE_OPTIONS, ['small', 'medium', 'large']);
for (const type of ['Handbag / Shoulder Bag', 'Clutch', 'Backpack', 'Other']) {
  assert.deepEqual(
    bagRules.getBagTypeSizeOptions(type),
    type === 'Handbag / Shoulder Bag' ? bagRules.BAG_SIZE_OPTIONS : [],
  );
}

const types = ['Handbag / Shoulder Bag', 'Clutch', 'Backpack', 'Other'];
const patterns = ['solid', 'animal print', 'sequins / glitter', 'other'];
assert.deepEqual(t.getTypeOptions('bags'), types);
for (const type of types) {
  assert.deepEqual(bagRules.BAG_RULES[type.toLowerCase()], {
    patterns,
    sizes: type === 'Handbag / Shoulder Bag' ? ['small', 'medium', 'large'] : [],
  });
  assert.deepEqual(t.getPatternOptions('bags', type), patterns);
  assert.deepEqual(
    t.getBagSizeOptions('bags', type),
    type === types[0] ? ['small', 'medium', 'large'] : [],
  );
  for (const getOptions of [
    t.getFitOptions,
    t.getItemLengthOptions,
    t.getSleeveOptions,
    t.getRiseOptions,
    t.getHeelHeightOptions,
  ])
    assert.deepEqual(getOptions('bags', type), []);
}
const baseline = JSON.parse(fs.readFileSync('scripts/bags-other-categories-baseline.json', 'utf8'));
for (const [category, entries] of Object.entries(baseline)) {
  if (category === 'jackets-coats') continue; // Covered by the Jackets & Coats regression suite.
  if (category === 'knitwear') continue; // Covered by the Knitwear specification/regression suite.
  assert.deepEqual(t.getTypeOptions(category), Object.keys(entries).filter(Boolean));
  for (const [type, expected] of Object.entries(entries))
    assert.deepEqual(
      {
        patterns: t.getPatternOptions(category, type),
        lengths: t.getItemLengthOptions(category, type),
        fits: t.getFitOptions(category, type),
        sleeves: t.getSleeveOptions(category, type),
        rises: t.getRiseOptions(category, type),
        heels: t.getHeelHeightOptions(category, type),
        hasSleeves: t.itemTypeHasSleeveLength(category, type),
      },
      expected,
    );
}
const base = {
  id: 'bag',
  user_id: null,
  name: 'Bag',
  category: 'bags',
  sub_category: 'Handbag / Shoulder Bag',
  brand: 'Brand',
  notes: 'Notes',
  favorite: true,
  image_url: 'image',
  color: 'black',
  colors: ['black'],
  style: ['classic'],
  season: ['all year'],
  created_at: '2026-11-01',
  pattern: 'solid',
};
const regular = [
  'Shoulder Bag',
  'Handbag',
  'Crossbody Bag',
  'Tote Bag',
  'Hobo Bag',
  'Satchel',
  'Bucket Bag',
  'Cross-Body Bag',
  'Handbag/Shoulder Bag',
];
const cases = [
  ...regular.map((sub_category) => [{ sub_category }, { sub_category: types[0] }]),
  [{ sub_category: 'clutch bag' }, { sub_category: 'Clutch' }],
  [{ sub_category: 'back pack' }, { sub_category: 'Backpack' }],
  [{ sub_category: 'Duffel Bag' }, { sub_category: 'Other' }],
  [{ sub_category: 'Suitcase' }, { sub_category: 'Other' }],
  [{ sub_category: 'Wallet' }, { sub_category: 'Other' }],
  [{ sub_category: 'Evening Bag' }, { sub_category: 'Other' }],
  [{ sub_category: 'Clutch' }, { sub_category: 'Clutch' }],
  [{ sub_category: 'Backpack' }, { sub_category: 'Backpack' }],
  [{ sub_category: 'Other' }, { sub_category: 'Other' }],
  [{ pattern: 'floral' }, { pattern: undefined }],
  [{ pattern: 'Animal Print' }, { pattern: 'animal print' }],
];
for (const [input, output] of cases) {
  const original = { ...base, ...input },
    before = JSON.stringify(original),
    normalized = t.normalizeBagsItem(original);
  assert.equal(JSON.stringify(original), before);
  for (const [key, value] of Object.entries(output)) assert.deepEqual(normalized[key], value);
  assert.equal(normalized.legacy_bag_attributes, undefined);
  assert.deepEqual(t.normalizeBagsItem(normalized), normalized);
}
for (const category of Object.keys(baseline)) {
  const item = { ...base, category };
  assert.equal(t.normalizeBagsItem(item), item);
}
let stored = JSON.stringify([{ ...base, sub_category: 'Crossbody Bag', fit: 'fitted' }]),
  writes = 0;
global.localStorage = {
  getItem: () => stored,
  setItem: (_, value) => {
    stored = value;
    writes++;
  },
};
const read = t.getLocalItems()[0];
assert.equal(writes, 1);
assert.equal(read.sub_category, types[0]);
assert.equal(read.fit, undefined);
const cleanStored = stored;
t.getLocalItems();
assert.equal(writes, 1);
assert.equal(stored, cleanStored);
t.updateLocalItem('bag', { notes: 'Updated' });
const persisted = JSON.parse(stored)[0];
assert.equal(persisted.sub_category, types[0]);
assert.equal(persisted.name, base.name);
const ai = t.normalizeAITags({
  category: 'bags',
  subCategory: 'Tote Bag',
  pattern: 'solid',
  colors: ['black'],
  fit: '',
  sleeveLength: '',
  itemLength: '',
  style: 'classic',
  season: 'all year',
});
assert.equal(ai.subCategory, types[0]);
let states, index;
const hooks = {
  useState(initial) {
    const i = index++;
    if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
    return [
      states[i],
      (value) => {
        states[i] = typeof value === 'function' ? value(states[i]) : value;
      },
    ];
  },
  useRef: (value) => ({ current: value }),
  useEffect() {},
};
const noop = () => null;
const deps = {
  react: hooks,
  '../lib/wardrobe': t,
  'lucide-react': new Proxy({}, { get: () => noop }),
  './BrandAutocomplete': { BrandAutocomplete: noop },
  './SelectDropdown': { SelectDropdown: noop },
  '../lib/imageStorage': { useResolvedImageUrl: (value) => value },
  '../lib/imageProcessing': {},
  '../lib/whiteBackgroundRemoval': {},
  '../lib/colorPrediction': {},
  '../lib/categoryPrediction': {},
  '../lib/imageClassifier': {},
};
deps['./JacketsAttributeFields'] = load('src/components/JacketsAttributeFields.tsx', deps);
for (const name of ['Top', 'Bottom', 'Dress', 'Shoe'])
  deps[`./${name}AttributeFields`] = load(`src/components/${name}AttributeFields.tsx`, deps);
deps['./KnitwearAttributeFields'] = load('src/components/KnitwearAttributeFields.tsx', deps);
function nodes(root) {
  return React.isValidElement(root)
    ? [root, ...React.Children.toArray(root.props.children).flatMap(nodes)]
    : [];
}
(async () => {
  const Upload = load('src/components/UploadModal.tsx', deps).UploadModal;
  for (const [subCategory, value, expectedValue] of [
    ['Tote Bag', ' LARGE ', 'large'],
    ['Handbag / Shoulder Bag', 'invalid', ''],
    ['Clutch', 'small', ''],
    ['Backpack', 'medium', ''],
    ['Other', 'large', ''],
  ]) {
    states = [];
    let saved;
    const render = () => {
      index = 0;
      return Upload({
        onClose() {},
        onSave: async (item) => {
          saved = item;
        },
      });
    };
    render();
    states[0] = 'tagging';
    states[1] = { ...states[1], ...base, boot_length: 'ankle', bag_size: 'small' };
    states[3] = 'image';
    states[11] = { ...ai, subCategory, bagSize: value, bootLength: 'invalid' };
    states[12] = 'use';
    nodes(render())
      .find(
        (n) =>
          n.type === 'button' &&
          React.Children.toArray(n.props.children).includes('Use These Tags'),
      )
      .props.onClick();
    assert.equal(states[0], 'review');
    assert.equal(states[1].bag_size, expectedValue);
    assert.equal(states[1].boot_length, '');
    await nodes(render())
      .find((n) => n.type === 'form')
      .props.onSubmit({ preventDefault() {} });
    assert.ok(saved);
    assert.equal(saved.bag_size, expectedValue || undefined);
    assert.equal(saved.boot_length, undefined);
  }
  for (const kind of ['Upload', 'Edit']) {
    const name = kind === 'Upload' ? 'UploadModal' : 'EditItemModal',
      Component = load(`src/components/${name}.tsx`, deps)[name];
    for (const type of types) {
      states = [];
      let saved;
      const item = { ...base, sub_category: type };
      const render = () => {
        index = 0;
        return Component({
          item,
          onClose() {},
          onSave: async (value) => {
            saved = value;
          },
        });
      };
      render();
      if (kind === 'Upload') {
        states[0] = 'review';
        states[3] = 'image';
        states[1] = { ...states[1], ...item };
      }
      const controls = nodes(render());
      assert.deepEqual(
        controls
          .find((n) => n.props.ariaLabel === 'Type')
          .props.options.filter((o) => o.value)
          .map((o) => o.value),
        types,
      );
      assert.deepEqual(
        controls
          .find((n) => n.props.ariaLabel === 'Pattern')
          .props.options.filter((o) => o.value)
          .map((o) => o.value),
        patterns,
      );
      assert.deepEqual(
        controls
          .filter((n) => ['Type', 'Pattern'].includes(n.props.ariaLabel))
          .map((n) => n.props.ariaLabel),
        ['Type', 'Pattern'],
      );
      for (const forbidden of [
        'Fit',
        'Item length',
        'Sleeve length',
        'Shoulder / neck style',
        'Rise',
        'Heel height',
        'Texture / material',
        'Strap type',
        'Closure',
        'Handle type',
        'Hardware',
        'Bag shape',
        'Occasion',
      ])
        assert.equal(
          controls.some((n) => n.props.ariaLabel === forbidden),
          false,
        );
      const size = controls.find((n) => n.props.ariaLabel === 'Bag size');
      assert.equal(Boolean(size), type === types[0]);
      if (size) {
        assert.deepEqual(
          size.props.options.filter((o) => o.value).map((o) => o.value),
          ['small', 'medium', 'large'],
        );
        size.props.onChange('medium');
      }
      controls.find((n) => n.props.ariaLabel === 'Pattern').props.onChange('animal print');
      await nodes(render())
        .find((n) => n.type === 'form')
        .props.onSubmit({ preventDefault() {} });
      assert.ok(saved);
      assert.equal(saved.sub_category, type);
      assert.equal(saved.pattern, 'animal print');
      assert.equal(saved.bag_size, type === types[0] ? 'medium' : undefined);
      assert.equal(saved.name, base.name);
      assert.deepEqual(saved.colors, base.colors);
      assert.equal(saved.brand, base.brand);
      assert.equal(saved.notes, base.notes);
      if (size) {
        controls.find((n) => n.props.ariaLabel === 'Type').props.onChange('Clutch');
        assert.equal(states[kind === 'Upload' ? 1 : 0].bag_size, '');
        assert.equal(
          nodes(render()).some((n) => n.props.ariaLabel === 'Bag size'),
          false,
        );
      }
    }
    if (kind === 'Edit') {
      for (const sub_category of [
        'Shoulder Bag',
        'Handbag',
        'Crossbody Bag',
        'Tote Bag',
        'Clutch',
        'Backpack',
        'Duffel Bag',
      ]) {
        states = [];
        index = 0;
        let saved;
        const controls = nodes(
          Component({
            item: { ...base, sub_category },
            onClose() {},
            onSave: async (value) => {
              saved = value;
            },
          }),
        );
        await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
        assert.ok(types.includes(saved.sub_category));
        assert.equal(saved.legacy_bag_attributes, undefined);
      }
    }
  }
  const { FilterBar } = load('src/components/FilterBar.tsx', deps);
  assert.deepEqual(
    nodes(
      FilterBar({
        filters: { category: 'bags', type: '', color: '', style: 'all', season: 'all', search: '' },
        onChange() {},
      }),
    )
      .find((n) => n.props.ariaLabel === 'Filter by type')
      .props.options.slice(1)
      .map((o) => o.value),
    types,
  );
  const { ItemDetailsModal } = load('src/components/ItemDetailsModal.tsx', deps);
  states = [];
  index = 0;
  const details = nodes(
    ItemDetailsModal({
      item: { ...base, sub_category: 'Tote Bag', fit: 'fitted', bag_size: 'small' },
      onClose() {},
      onEdit() {},
      onStyle() {},
      onStyleWithAI() {},
    }),
  );
  assert.equal(details.find((n) => n.props.label === 'Type').props.value, types[0]);
  assert.equal(details.find((n) => n.props.label === 'Size').props.value, 'small');
  assert.equal(
    details.some((n) => n.props.label === 'Fit' || n.props.label === 'Texture / Material'),
    false,
  );
  assert.deepEqual(
    details.filter((n) => ['Type', 'Pattern'].includes(n.props.label)).map((n) => n.props.label),
    ['Type', 'Pattern'],
  );
  console.log(
    'PASS all 4 Bags Types and exact patterns, Add/Edit controls and saves, filters/details, legacy regular-bag grouping, unknown types as Other, one-time cleanup on read and persistence.',
  );
  console.log(
    'PASS all non-Bags option lists match the pre-change snapshot, including Tops, Bottoms, Dresses & Jumpsuits and Shoes.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
