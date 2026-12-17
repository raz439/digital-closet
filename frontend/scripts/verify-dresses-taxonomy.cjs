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
const categoryRules = load('src/lib/dressesTaxonomy.ts');
const sleeves = ['sleeveless', 'short sleeve', 'long sleeve'];
const patterns = [
  'solid',
  'stripes',
  'floral',
  'plaid',
  'animal print',
  'graphic / printed',
  'polka dots',
  'sequins / glitter',
  'other',
];
const expected = {
  Dress: {
    fits: ['slim', 'regular', 'loose', 'flowy'],
    lengths: ['mini', 'midi', 'maxi'],
    sleeves,
    patterns,
  },
  Jumpsuit: {
    fits: ['slim', 'regular', 'loose', 'flowy', 'tailored'],
    lengths: ['short', 'knee length', '3/4 length', 'ankle length', 'full length'],
    sleeves,
    patterns,
  },
  Other: {
    fits: ['slim', 'regular', 'loose', 'flowy', 'tailored'],
    lengths: [
      'mini',
      'midi',
      'maxi',
      'short',
      'knee length',
      '3/4 length',
      'ankle length',
      'full length',
    ],
    sleeves,
    patterns,
  },
};
assert.deepEqual(t.getTypeOptions('dresses'), Object.keys(expected));
for (const [type, e] of Object.entries(expected)) {
  assert.deepEqual(categoryRules.getDressTypeRules(type), e);
  assert.deepEqual(t.getFitOptions('dresses', type), e.fits);
  assert.deepEqual(t.getItemLengthOptions('dresses', type), e.lengths);
  assert.deepEqual(t.getSleeveOptions('dresses', type), e.sleeves);
  assert.equal(t.itemTypeHasSleeveLength('dresses', type), Boolean(e.sleeves.length));
  assert.deepEqual(t.getPatternOptions('dresses', type), e.patterns);
  assert.deepEqual(t.getRiseOptions('dresses', type), []);
  for (const value of ['halter', 'strapless', 'thin straps', 'one shoulder', 'off shoulder'])
    assert.equal(t.getValidSleeveLength('dresses', value, type), '');
}
const baseline = JSON.parse(
  fs.readFileSync('scripts/dresses-other-categories-baseline.json', 'utf8'),
);
for (const [category, types] of Object.entries(baseline)) {
  if (['shoes', 'bags', 'knitwear', 'jackets-coats'].includes(category)) continue; // Covered by the Shoes specification/regression suite.
  assert.deepEqual(t.getTypeOptions(category), Object.keys(types).filter(Boolean));
  for (const [type, e] of Object.entries(types))
    assert.deepEqual(
      {
        patterns: t.getPatternOptions(category, type),
        lengths: t.getItemLengthOptions(category, type),
        fits: t.getFitOptions(category, type),
        sleeves: t.getSleeveOptions(category, type),
        rises: t.getRiseOptions(category, type),
        hasSleeves: t.itemTypeHasSleeveLength(category, type),
      },
      e,
    );
}
const base = {
  id: 'dress',
  user_id: null,
  name: 'One piece',
  category: 'dresses',
  sub_category: 'Dress',
  brand: 'Brand',
  notes: 'Notes',
  favorite: true,
  image_url: 'image',
  color: 'blue',
  colors: ['blue'],
  style: ['casual'],
  season: ['summer'],
  created_at: '2026-11-01',
  pattern: 'solid',
  fit: 'regular',
  item_length: 'midi',
  sleeve_length: 'short sleeve',
};
const cases = [
  ...['Dress', 'Jumpsuit'].flatMap((sub_category) =>
    ['halter', 'strapless', 'thin straps', 'one shoulder', 'off shoulder'].map((sleeve_length) => [
      { sub_category, sleeve_length },
      { sub_category, shoulder_neck_style: undefined, sleeve_length: undefined },
    ]),
  ),
  [{ sleeve_length: 'one-shoulder' }, { shoulder_neck_style: undefined, sleeve_length: undefined }],
  [{ sleeve_length: 'long' }, { sleeve_length: 'long sleeve' }],
  [
    { sleeve_length: 'halter', shoulder_neck_style: 'strapless' },
    { sleeve_length: undefined, shoulder_neck_style: undefined },
  ],
  [
    {
      sub_category: 'Other',
      sleeve_length: 'halter',
      shoulder_neck_style: 'one shoulder',
      item_length: 'midi',
    },
    { sleeve_length: undefined, shoulder_neck_style: undefined, item_length: 'midi' },
  ],
  [{ pattern: 'lace' }, { pattern: undefined }],
  [{ pattern: 'denim' }, { pattern: undefined }],
  [{ pattern: 'knit / ribbed' }, { pattern: undefined }],
  [{ pattern: 'graphic' }, { pattern: 'graphic / printed' }],
  [{ fit: 'fitted' }, { fit: 'slim' }],
  [{ fit: 'oversized' }, { fit: undefined }],
  [{ fit: 'loose' }, { fit: 'loose' }],
  [{ sub_category: 'Jumpsuit', fit: 'loose' }, { fit: 'loose' }],
  [{ texture_material: ['silk', 'lace'] }, { texture_material: undefined, pattern: 'solid' }],
  [{ sub_category: 'Gown' }, { sub_category: 'Other', fit: 'regular', item_length: 'midi' }],
];
for (const [input, output] of cases) {
  const original = { ...base, ...input },
    before = JSON.stringify(original);
  const normalized = t.normalizeDressesItem(original);
  const cleaned = t.cleanupWardrobeItem(original);
  assert.equal(JSON.stringify(original), before);
  for (const [key, value] of Object.entries(output)) assert.deepEqual(cleaned[key], value);
  assert.equal(cleaned.legacy_dress_attributes, undefined);
  assert.deepEqual(t.normalizeDressesItem(normalized), normalized);
  assert.deepEqual(t.cleanupWardrobeItem(cleaned), cleaned);
}
for (const category of [
  'tops',
  'bottoms',
  'knitwear',
  'jackets-coats',
  'shoes',
  'bags',
  'accessories',
]) {
  const item = { ...base, category };
  assert.equal(t.normalizeDressesItem(item), item);
}
let stored = JSON.stringify([{ ...base, fit: 'fitted', sleeve_length: 'halter', pattern: 'lace' }]),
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
assert.equal(read.sleeve_length, undefined);
assert.equal(read.fit, 'slim');
t.updateLocalItem('dress', { notes: 'Updated' });
let persisted = JSON.parse(stored)[0];
assert.equal(persisted.sleeve_length, undefined);
assert.equal(persisted.pattern, undefined);
assert.equal(persisted.notes, 'Updated');
t.updateLocalItem('dress', { fit: undefined });
assert.equal(JSON.parse(stored)[0].fit, undefined);
const added = t.addLocalItem({
  ...base,
  shoulder_neck_style: 'one shoulder',
  texture_material: ['satin', 'lace'],
});
const addedStored = t.getLocalItems().find((item) => item.id === added.id);
assert.equal(addedStored.shoulder_neck_style, undefined);
assert.equal(addedStored.texture_material, undefined);
const ai = t.normalizeAITags({
  category: 'dresses',
  subCategory: 'Jumpsuit',
  fit: 'loose',
  itemLength: 'short',
  sleeveLength: 'halter',
  pattern: 'graphic',
  colors: ['blue'],
  style: 'casual',
  season: 'summer',
  textureMaterial: ['linen'],
});
assert.equal(ai.shoulderNeckStyle, undefined);
assert.equal(ai.sleeveLength, '');
assert.equal(ai.pattern, 'graphic / printed');
assert.equal(ai.fit, 'loose');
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
const fields = load('src/components/DressAttributeFields.tsx', deps);
deps['./ShoeAttributeFields'] = load('src/components/ShoeAttributeFields.tsx', deps);
deps['./DressAttributeFields'] = fields;
deps['./TopAttributeFields'] = load('src/components/TopAttributeFields.tsx', deps);
deps['./BottomAttributeFields'] = load('src/components/BottomAttributeFields.tsx', deps);
deps['./KnitwearAttributeFields'] = load('src/components/KnitwearAttributeFields.tsx', deps);
function nodes(root) {
  return React.isValidElement(root)
    ? [
        root,
        ...React.Children.toArray(
          root.type === fields.DressAttributeFields
            ? fields.DressAttributeFields(root.props)
            : root.props.children,
        ).flatMap(nodes),
      ]
    : [];
}
(async () => {
  for (const kind of ['Upload', 'Edit']) {
    const name = kind === 'Upload' ? 'UploadModal' : 'EditItemModal',
      Component = load(`src/components/${name}.tsx`, deps)[name];
    for (const [type, e] of Object.entries(expected)) {
      states = [];
      let saved;
      const data = {
        ...base,
        sub_category: type,
        fit: e.fits[0],
        item_length: e.lengths[0],
        sleeve_length: e.sleeves[0],
        // Obsolete fields on the stored item must never reach the saved item.
        shoulder_neck_style: 'halter',
        texture_material: ['satin', 'lace'],
      };
      const render = () => {
        index = 0;
        return Component({
          item: data,
          onClose() {},
          onSave: async (value) => {
            saved = value;
          },
        });
      };
      render();
      const formIndex = kind === 'Upload' ? 1 : 0;
      if (kind === 'Upload') {
        states[0] = 'review';
        states[3] = 'image';
        states[1] = {
          ...states[1],
          ...data,
          item_length: data.item_length || '',
          sleeve_length: data.sleeve_length || '',
        };
      }
      const controls = nodes(render());
      const order = controls
        .filter((n) =>
          [
            'Fit',
            'Item length',
            'Sleeve length',
            'Shoulder / neck style',
            'Pattern',
            'Texture / material',
          ].includes(n.props.ariaLabel),
        )
        .map((n) => n.props.ariaLabel);
      assert.deepEqual(order, [
        'Fit',
        ...(e.lengths.length ? ['Item length'] : []),
        ...(e.sleeves.length ? ['Sleeve length'] : []),
        'Pattern',
      ]);
      for (const [aria, options] of [
        ['Fit', e.fits],
        ['Item length', e.lengths],
        ['Sleeve length', e.sleeves],
        ['Shoulder / neck style', []],
        ['Pattern', e.patterns],
        ['Texture / material', []],
      ]) {
        const control = controls.find((n) => n.props.ariaLabel === aria);
        if (options.length)
          assert.deepEqual(
            control.props.options.filter((o) => o.value).map((o) => o.value),
            options,
          );
        else assert.equal(control, undefined);
      }
      assert.equal(
        controls.some((n) => n.props.ariaLabel === 'Rise' || n.props.ariaLabel === 'Neckline'),
        false,
      );
      await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
      assert.ok(saved);
      assert.equal(saved.fit, data.fit);
      assert.equal(saved.item_length, data.item_length);
      assert.equal(saved.sleeve_length, data.sleeve_length);
      assert.equal(saved.shoulder_neck_style, undefined);
      assert.equal(saved.texture_material, undefined);
      controls.find((n) => n.props.ariaLabel === 'Type').props.onChange('Other');
      assert.equal(states[formIndex].item_length, data.item_length);
      assert.equal(states[formIndex].sleeve_length, data.sleeve_length);
      if (type === 'Jumpsuit') {
        states[formIndex].fit = 'loose';
        controls.find((n) => n.props.ariaLabel === 'Type').props.onChange('Dress');
        assert.equal(states[formIndex].fit, 'loose');
      }
      controls.find((n) => n.props.ariaLabel === 'Category').props.onChange('shoes');
      if (kind === 'Edit') {
        assert.equal(states[formIndex].shoulder_neck_style, undefined);
        assert.equal(states[formIndex].texture_material, undefined);
      }
    }
    if (kind === 'Edit') {
      states = [];
      index = 0;
      let saved;
      const controls = nodes(
        Component({
          item: { ...base, sleeve_length: 'strapless', pattern: 'denim' },
          onClose() {},
          onSave: async (value) => {
            saved = value;
          },
        }),
      );
      await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
      assert.equal(saved.shoulder_neck_style, undefined);
      assert.equal(saved.texture_material, undefined);
      assert.equal(saved.legacy_dress_attributes, undefined);
      assert.equal(saved.sleeve_length, undefined);
      assert.equal(saved.pattern, undefined);
    }
  }
  const { FilterBar } = load('src/components/FilterBar.tsx', deps);
  assert.deepEqual(
    nodes(
      FilterBar({
        filters: {
          category: 'dresses',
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
  const details = nodes(
    ItemDetailsModal({
      item: { ...base, sleeve_length: 'halter', pattern: 'lace' },
      onClose() {},
      onEdit() {},
      onStyle() {},
      onStyleWithAI() {},
    }),
  );
  assert.equal(
    details.some(
      (n) => n.props.label === 'Shoulder / Neck Style' || n.props.label === 'Texture / Material',
    ),
    false,
  );
  console.log(
    'PASS Dress/Jumpsuit/Other values, field order/visibility, Add/Edit saves and type changes, filter/details, removal of obsolete constructions/materials without archives, one-time cleanup on read, persistence and AI normalization.',
  );
  console.log(
    'PASS all non-Dresses taxonomy options match the pre-change snapshot, including Tops and Bottoms.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
