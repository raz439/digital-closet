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
      (id.startsWith('.')
        ? load(path.resolve(path.dirname(file), id + '.ts'), overrides)
        : require(id)),
    module,
    module.exports,
  );
  return module.exports;
}
const t = load('src/lib/supabase.ts');
const lengths = ['short', 'knee length', '3/4 length', 'ankle length', 'full length'];
const rises = ['low rise', 'mid rise', 'high rise'];
const generalFits = ['slim', 'regular', 'loose', 'oversized', 'flowy', 'tailored'];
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
    patterns: ['solid', 'stripes', 'ripped', 'printed', 'other'],
    textures: [],
  },
  Pants: {
    fits: generalFits,
    lengths,
    rises,
    patterns: [
      'solid',
      'stripes',
      'plaid',
      'floral',
      'animal print',
      'printed',
      'polka dots',
      'other',
    ],
    textures: [
      'linen',
      'satin',
      'velvet',
      'leather / faux leather',
      'knit',
      'ribbed',
      'mesh',
      'lace',
      'other',
    ],
  },
  Sweatpants: {
    fits: ['slim', 'regular', 'loose', 'oversized'],
    lengths,
    rises: [],
    patterns: ['solid', 'stripes', 'printed', 'graphic', 'other'],
    textures: ['fleece', 'cotton', 'knit', 'ribbed', 'velour / velvet', 'other'],
  },
  Leggings: {
    fits: ['slim', 'flared'],
    lengths,
    rises: [],
    patterns: ['solid', 'printed', 'stripes', 'animal print', 'other'],
    textures: [],
  },
  Skirt: {
    fits: ['fitted', 'flowy'],
    lengths: ['mini', 'midi', 'maxi'],
    rises: [],
    patterns: [
      'solid',
      'stripes',
      'floral',
      'plaid',
      'animal print',
      'printed',
      'polka dots',
      'sequins / glitter',
      'other',
    ],
    textures: [
      'denim',
      'satin',
      'velvet',
      'leather / faux leather',
      'knit',
      'ribbed',
      'lace',
      'mesh',
      'other',
    ],
  },
  Other: {
    fits: generalFits,
    lengths,
    rises: [],
    patterns: [
      'solid',
      'stripes',
      'floral',
      'plaid',
      'animal print',
      'printed',
      'polka dots',
      'other',
    ],
    textures: [
      'denim',
      'linen',
      'satin',
      'velvet',
      'leather / faux leather',
      'knit',
      'ribbed',
      'lace',
      'mesh',
      'other',
    ],
  },
};
assert.deepEqual(t.getTypeOptions('bottoms'), Object.keys(expected));
for (const [type, e] of Object.entries(expected)) {
  assert.deepEqual(t.getFitOptions('bottoms', type), e.fits);
  assert.deepEqual(t.getItemLengthOptions('bottoms', type), e.lengths);
  assert.deepEqual(t.getRiseOptions('bottoms', type), e.rises);
  assert.deepEqual(t.getPatternOptions('bottoms', type), e.patterns);
  assert.deepEqual(t.getTextureMaterialOptions('bottoms', type), e.textures);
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
        shoulders: t.getShoulderNeckOptions(category, type),
        textures: t.getTextureMaterialOptions(category, type),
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
  [{ sub_category: 'Skirt', fit: 'fitted' }, { fit: 'fitted' }],
  [{ sub_category: 'Skirt', fit: 'slim' }, { fit: 'fitted' }],
  [
    { sub_category: 'Skirt', pattern: 'denim', item_length: 'midi' },
    { pattern: undefined, texture_material: ['denim'] },
  ],
  [
    { sub_category: 'Skirt', pattern: 'knit / ribbed' },
    { pattern: undefined, texture_material: ['knit', 'ribbed'] },
  ],
  [{ sub_category: 'Pants', pattern: 'graphic' }, { pattern: 'printed' }],
  [{ sub_category: 'Sweatpants', pattern: 'graphic' }, { pattern: 'graphic' }],
  [{ sub_category: 'Jeans', fit: 'oversized' }, { fit: undefined }],
  [
    { sub_category: 'Leggings', texture_material: ['satin'], rise: 'high rise' },
    { texture_material: undefined, rise: undefined },
  ],
];
for (const [input, output] of cases) {
  const original = { ...base, ...input },
    before = JSON.stringify(original);
  const migrated = t.normalizeBottomsItem(original);
  assert.equal(JSON.stringify(original), before);
  for (const [key, value] of Object.entries(output)) assert.deepEqual(migrated[key], value);
  for (const key of ['sub_category', 'fit', 'item_length', 'rise', 'pattern', 'texture_material'])
    if (original[key] && JSON.stringify(original[key]) !== JSON.stringify(migrated[key]))
      assert.deepEqual(migrated.legacy_bottom_attributes[key], original[key]);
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
let item = t.getLocalItems()[0];
assert.equal(item.fit, 'fitted');
assert.deepEqual(item.texture_material, ['denim']);
assert.equal(writes, 0);
t.updateLocalItem('bottom', { notes: 'Updated' });
assert.equal(JSON.parse(stored)[0].fit, 'fitted');
assert.equal(JSON.parse(stored)[0].legacy_bottom_attributes.pattern, 'denim');
t.updateLocalItem('bottom', { fit: undefined });
assert.equal(JSON.parse(stored)[0].fit, undefined);
item = t.addLocalItem({ ...base, sub_category: 'Skirt', fit: 'fitted', item_length: 'midi' });
assert.equal(item.fit, 'fitted');
assert.equal(t.getLocalItems().find((i) => i.id === item.id).fit, 'fitted');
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
assert.equal(ai.pattern, 'printed');
assert.deepEqual(ai.textureMaterial, ['linen']);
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
  '../lib/supabase': t,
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
        texture_material: e.textures.length ? [e.textures[0]] : undefined,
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
          texture_material: data.texture_material || [],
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
        ...(e.textures.length ? ['Texture / material'] : []),
      ]);
      for (const [aria, expectedOptions] of [
        ['Fit', e.fits],
        ['Item length', e.lengths],
        ['Rise', e.rises],
        ['Pattern', e.patterns],
        ['Texture / material', e.textures],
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
      assert.deepEqual(saved.texture_material, e.textures.length ? [e.textures[0]] : []);
      assert.equal(saved.name, data.name);
      assert.deepEqual(saved.colors, data.colors);
      controls.find((n) => n.props.ariaLabel === 'Type').props.onChange('Leggings');
      assert.equal(states[formIndex].rise, '');
      assert.deepEqual(states[formIndex].texture_material, []);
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
      assert.equal(saved.legacy_bottom_attributes.sub_category, 'Tailored Pants');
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
  assert.deepEqual(detailNodes.find((n) => n.props.label === 'Texture / Material').props.value, [
    'linen',
  ]);
  console.log(
    'PASS all Bottoms values, unrestricted cut/length combinations, Upload/Edit visibility/order/save/type changes, filters/details, legacy compatibility, Skirt fitted persistence, AI context, and unchanged non-Bottoms options.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
