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
const categoryRules = load('src/lib/bottomsTaxonomy.ts');
const lengths = ['short', 'knee length', '3/4 length', 'ankle length', 'full length'];
const rises = ['low rise', 'mid rise', 'high rise'];
const expected = {
  Jeans: {
    fits: [
      'skinny',
      'straight',
      'wide leg',
      'flared / bootcut',
      'baggy',
      'balloon / barrel',
      'mom',
    ],
    lengths,
    rises,
    patterns: ['solid', 'stripes', 'graphic / printed', 'other'],
  },
  Pants: {
    fits: ['slim', 'regular', 'loose', 'flowy', 'tailored'],
    lengths,
    rises,
    patterns: [
      'solid',
      'stripes',
      'plaid',
      'floral',
      'animal print',
      'graphic / printed',
      'polka dots',
      'other',
    ],
  },
  Sweatpants: {
    fits: ['slim', 'regular', 'baggy'],
    lengths,
    rises: [],
    patterns: ['solid', 'stripes', 'graphic / printed', 'other'],
  },
  Leggings: {
    fits: ['slim', 'flared'],
    lengths,
    rises,
    patterns: ['solid', 'graphic / printed', 'stripes', 'animal print', 'other'],
  },
  Skirt: {
    fits: ['slim', 'regular', 'flowy'],
    lengths: ['mini', 'midi', 'maxi'],
    rises,
    patterns: [
      'solid',
      'stripes',
      'floral',
      'plaid',
      'animal print',
      'graphic / printed',
      'polka dots',
      'sequins / glitter',
      'other',
    ],
  },
  Other: {
    fits: [
      'skinny',
      'straight',
      'wide leg',
      'flared / bootcut',
      'baggy',
      'balloon / barrel',
      'mom',
      'slim',
      'regular',
      'loose',
      'flowy',
      'tailored',
      'flared',
    ],
    lengths: [...lengths, 'mini', 'midi', 'maxi'],
    rises,
    patterns: [
      'solid',
      'stripes',
      'graphic / printed',
      'plaid',
      'floral',
      'animal print',
      'polka dots',
      'sequins / glitter',
      'other',
    ],
  },
};
assert.deepEqual(t.getTypeOptions('bottoms'), Object.keys(expected));
for (const [type, e] of Object.entries(expected)) {
  assert.deepEqual(categoryRules.getBottomTypeRules(type), e);
  assert.deepEqual(t.getFitOptions('bottoms', type), e.fits);
  assert.deepEqual(t.getItemLengthOptions('bottoms', type), e.lengths);
  assert.deepEqual(t.getRiseOptions('bottoms', type), e.rises);
  assert.deepEqual(t.getPatternOptions('bottoms', type), e.patterns);
  assert.deepEqual(t.getSleeveOptions('bottoms', type), []);
  for (const fit of e.fits)
    for (const length of e.lengths) {
      assert.equal(t.getValidFit('bottoms', type, fit), fit);
      assert.equal(t.getValidItemLength('bottoms', type, length), length);
    }
}
const baseline = JSON.parse(
  fs.readFileSync('scripts/bottoms-other-categories-baseline.json', 'utf8'),
);
for (const [category, types] of Object.entries(baseline)) {
  if (['dresses', 'shoes', 'bags', 'knitwear', 'jackets-coats'].includes(category)) continue; // Covered by the Dresses specification/regression suite.
  assert.deepEqual(t.getTypeOptions(category), Object.keys(types).filter(Boolean));
  for (const [type, e] of Object.entries(types)) {
    assert.deepEqual(
      {
        patterns: t.getPatternOptions(category, type),
        lengths: t.getItemLengthOptions(category, type),
        fits: t.getFitOptions(category, type),
        sleeves: t.getSleeveOptions(category, type),
        hasSleeves: t.itemTypeHasSleeveLength(category, type),
      },
      e,
    );
    assert.deepEqual(t.getRiseOptions(category, type), []);
  }
}
const base = {
  id: 'bottom',
  user_id: null,
  name: 'Bottom',
  category: 'bottoms',
  sub_category: 'Pants',
  brand: 'Brand',
  notes: 'Notes',
  favorite: false,
  image_url: 'image',
  color: 'blue',
  colors: ['blue'],
  style: ['casual'],
  season: ['summer'],
  created_at: '2026-11-01',
  pattern: 'solid',
  fit: 'regular',
  item_length: 'full length',
};
const cases = [
  [{ sub_category: 'Shorts' }, { sub_category: 'Pants', item_length: 'short' }],
  [
    { sub_category: 'Shorts', pattern: 'denim' },
    { sub_category: 'Jeans', item_length: 'short', pattern: undefined },
  ],
  [{ sub_category: 'Denim Shorts' }, { sub_category: 'Jeans', item_length: 'short' }],
  [{ sub_category: 'Tailored Pants' }, { sub_category: 'Pants', fit: 'tailored' }],
  [{ sub_category: 'Skirt', fit: 'fitted' }, { fit: 'slim' }],
  [{ sub_category: 'Skirt', fit: 'slim' }, { fit: 'slim' }],
  [{ sub_category: 'Skirt', pattern: 'denim', item_length: 'midi' }, { pattern: undefined }],
  [{ sub_category: 'Skirt', pattern: 'knit / ribbed' }, { pattern: undefined }],
  [{ sub_category: 'Pants', pattern: 'graphic' }, { pattern: 'graphic / printed' }],
  [{ sub_category: 'Sweatpants', pattern: 'graphic' }, { pattern: 'graphic / printed' }],
  [{ sub_category: 'Jeans', fit: 'oversized' }, { fit: undefined }],
  [{ sub_category: 'Leggings', rise: 'high rise' }, { rise: 'high rise' }],
];
for (const [input, output] of cases) {
  const original = { ...base, ...input },
    before = JSON.stringify(original);
  const migrated = t.normalizeBottomsItem(original);
  assert.equal(JSON.stringify(original), before);
  for (const [key, value] of Object.entries(output)) assert.deepEqual(migrated[key], value);
  assert.equal(migrated.legacy_bottom_attributes, undefined);
  assert.deepEqual(t.normalizeBottomsItem(migrated), migrated);
}
assert.equal(t.normalizeBottomsItem({ ...base, category: 'tops' }).category, 'tops');
let stored = JSON.stringify([
    { ...base, sub_category: 'Skirt', fit: 'fitted', item_length: 'midi', pattern: 'denim' },
  ]),
  writes = 0;
global.localStorage = {
  getItem: () => stored,
  setItem: (_, value) => {
    stored = value;
    writes++;
  },
};
// Reading persists the canonical fit and drops the unmapped pattern exactly once.
let item = t.getLocalItems()[0];
assert.equal(item.fit, 'slim');
assert.equal(item.pattern, undefined);
assert.equal(writes, 1);
t.getLocalItems();
assert.equal(writes, 1);
t.updateLocalItem('bottom', { notes: 'Updated' });
assert.equal(JSON.parse(stored)[0].fit, 'slim');
assert.equal(JSON.parse(stored)[0].notes, 'Updated');
t.updateLocalItem('bottom', { fit: undefined });
assert.equal(JSON.parse(stored)[0].fit, undefined);
item = t.addLocalItem({ ...base, sub_category: 'Skirt', fit: 'fitted', item_length: 'midi' });
assert.equal(item.fit, 'slim');
assert.equal(t.getLocalItems().find((i) => i.id === item.id).fit, 'slim');
const ai = t.normalizeAITags({
  category: 'bottoms',
  subCategory: 'Tailored Pants',
  fit: '',
  itemLength: 'short',
  sleeveLength: '',
  colors: ['blue'],
  pattern: 'graphic',
  style: 'classic',
  season: 'summer',
  rise: 'high rise',
  textureMaterial: ['linen'],
});
assert.equal(ai.subCategory, 'Pants');
assert.equal(ai.fit, 'tailored');
assert.equal(ai.rise, 'high rise');
assert.equal(ai.pattern, 'graphic / printed');
assert.equal(ai.textureMaterial, undefined);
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
const fields = load('src/components/BottomAttributeFields.tsx', deps);
deps['./ShoeAttributeFields'] = load('src/components/ShoeAttributeFields.tsx', deps);
deps['./DressAttributeFields'] = load('src/components/DressAttributeFields.tsx', deps);
deps['./BottomAttributeFields'] = fields;
deps['./TopAttributeFields'] = load('src/components/TopAttributeFields.tsx', deps);
deps['./KnitwearAttributeFields'] = load('src/components/KnitwearAttributeFields.tsx', deps);
function nodes(root) {
  return React.isValidElement(root)
    ? [
        root,
        ...React.Children.toArray(
          root.type === fields.BottomAttributeFields
            ? fields.BottomAttributeFields(root.props)
            : root.props.children,
        ).flatMap(nodes),
      ]
    : [];
}
(async () => {
  for (const kind of ['Upload', 'Edit']) {
    const name = kind === 'Upload' ? 'UploadModal' : 'EditItemModal';
    const Component = load(`src/components/${name}.tsx`, deps)[name];
    for (const [type, e] of Object.entries(expected)) {
      states = [];
      let saved;
      const data = {
        ...base,
        sub_category: type,
        fit: e.fits[0],
        item_length: e.lengths[0],
        rise: e.rises[0],
      };
      const props = {
        item: data,
        onClose() {},
        onSave: async (item) => {
          saved = item;
        },
      };
      const render = () => {
        index = 0;
        return Component(props);
      };
      render();
      const formIndex = kind === 'Upload' ? 1 : 0;
      if (kind === 'Upload') {
        states[0] = 'review';
        states[3] = 'image';
        states[1] = {
          ...states[1],
          ...data,
          rise: data.rise || '',
        };
      }
      const controls = nodes(render());
      const order = controls
        .filter((n) =>
          ['Fit', 'Item length', 'Rise', 'Pattern', 'Texture / material'].includes(
            n.props.ariaLabel,
          ),
        )
        .map((n) => n.props.ariaLabel);
      assert.deepEqual(order, [
        'Fit',
        'Item length',
        ...(e.rises.length ? ['Rise'] : []),
        'Pattern',
      ]);
      for (const [aria, expectedOptions] of [
        ['Fit', e.fits],
        ['Item length', e.lengths],
        ['Rise', e.rises],
        ['Pattern', e.patterns],
        ['Texture / material', []],
      ]) {
        const control = controls.find((n) => n.props.ariaLabel === aria);
        if (expectedOptions.length)
          assert.deepEqual(
            control.props.options.filter((o) => o.value).map((o) => o.value),
            expectedOptions,
          );
        else assert.equal(control, undefined);
      }
      await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
      assert.ok(saved);
      assert.equal(saved.fit, e.fits[0]);
      assert.equal(saved.item_length, e.lengths[0]);
      assert.equal(saved.rise, e.rises[0]);
      assert.equal(saved.texture_material, undefined);
      assert.equal(saved.name, data.name);
      assert.deepEqual(saved.colors, data.colors);
      controls.find((n) => n.props.ariaLabel === 'Type').props.onChange('Leggings');
      assert.equal(states[formIndex].rise, e.rises[0] || '');
      assert.equal(states[formIndex].texture_material, undefined);
    }
    states = [];
    let saved;
    const raw = { ...base, sub_category: 'Tailored Pants' };
    if (kind === 'Edit') {
      index = 0;
      const tree = Component({
        item: raw,
        onClose() {},
        onSave: async (value) => {
          saved = value;
        },
      });
      await nodes(tree)
        .find((n) => n.type === 'form')
        .props.onSubmit({ preventDefault() {} });
      assert.equal(saved.sub_category, 'Pants');
      assert.equal(saved.fit, 'tailored');
      assert.equal(saved.legacy_bottom_attributes, undefined);
    }
  }
  const { FilterBar } = load('src/components/FilterBar.tsx', deps);
  assert.deepEqual(
    nodes(
      FilterBar({
        filters: {
          category: 'bottoms',
          type: '',
          color: '',
          style: 'all',
          season: 'all',
          search: '',
        },
        onChange() {},
      }),
    )
      .find((n) => n.props.ariaLabel === 'Filter by type')
      .props.options.slice(1)
      .map((o) => o.value),
    Object.keys(expected),
  );
  const { ItemDetailsModal } = load('src/components/ItemDetailsModal.tsx', deps);
  states = [];
  index = 0;
  const detailNodes = nodes(
    ItemDetailsModal({
      item: { ...base, sub_category: 'Pants', rise: 'high rise', texture_material: ['linen'] },
      onClose() {},
      onEdit() {},
      onStyle() {},
      onStyleWithAI() {},
    }),
  );
  assert.equal(detailNodes.find((n) => n.props.label === 'Rise').props.value, 'high rise');
  assert.equal(
    detailNodes.some((n) => n.props.label === 'Texture / Material'),
    false,
  );
  console.log(
    'PASS all Bottoms values, unrestricted cut/length combinations, Upload/Edit visibility/order/save/type changes, filters/details, alias normalization without legacy archives, Skirt fitted persistence, AI context, and unchanged non-Bottoms options.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
