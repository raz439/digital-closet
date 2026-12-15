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
const categoryRules = load('src/lib/jacketsTaxonomy.ts');
const fits = ['slim', 'regular', 'loose', 'oversized', 'tailored'];
const lengths = ['cropped', 'regular', 'long'];
const sleeves = [];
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
  Blazer: { fits, sleeves, patterns },
  Coat: { fits, sleeves, patterns },
  Jacket: { fits, sleeves, patterns },
  Other: { fits, sleeves: ['sleeveless', 'short sleeve', 'long sleeve'], patterns },
};
assert.deepEqual(t.getTypeOptions('jackets-coats'), Object.keys(expected));
for (const [type, e] of Object.entries(expected)) {
  assert.deepEqual(categoryRules.getJacketsTypeRules(type), { ...e, lengths });
  assert.deepEqual(t.getFitOptions('jackets-coats', type), e.fits);
  assert.deepEqual(t.getItemLengthOptions('jackets-coats', type), lengths);
  assert.deepEqual(t.getSleeveOptions('jackets-coats', type), e.sleeves);
  assert.equal(t.itemTypeHasSleeveLength('jackets-coats', type), Boolean(e.sleeves.length));
  assert.deepEqual(t.getPatternOptions('jackets-coats', type), e.patterns);
  for (const fn of [t.getRiseOptions, t.getHeelHeightOptions])
    assert.deepEqual(fn('jackets-coats', type), []);
  assert.equal(
    t.getValidSleeveLength('jackets-coats', 'sleeveless', type),
    e.sleeves.length ? 'sleeveless' : '',
  );
  assert.equal(t.getValidFit('jackets-coats', type, 'flowy'), '');
  assert.equal(
    t.getValidFit('jackets-coats', type, 'tailored'),
    e.fits.includes('tailored') ? 'tailored' : '',
  );
}
const baseline = JSON.parse(
  fs.readFileSync('scripts/jackets-other-categories-baseline.json', 'utf8'),
);
for (const [category, types] of Object.entries(baseline)) {
  assert.deepEqual(t.getTypeOptions(category), Object.keys(types).filter(Boolean));
  for (const [type, e] of Object.entries(types))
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
      e,
    );
}
const base = {
  id: 'jacket',
  user_id: null,
  name: 'Knit',
  category: 'jackets-coats',
  sub_category: 'Jacket',
  brand: 'Brand',
  notes: 'Notes',
  favorite: true,
  image_url: 'image',
  color: 'blue',
  colors: ['blue'],
  style: ['cozy'],
  season: ['winter'],
  created_at: '2026-11-01',
  pattern: 'solid',
  fit: 'regular',
  item_length: 'regular',
  sleeve_length: 'long sleeve',
};
const aliases = {
  'Leather Jacket': 'Jacket',
  'Denim Jacket': 'Jacket',
  'Bomber Jacket': 'Jacket',
  'Rain Jacket': 'Jacket',
  'Trench Coat': 'Coat',
  'Puffer Jacket': 'Coat',
  'Puffer Coat': 'Coat',
  'Long Coat': 'Coat',
  'Cropped Puffer': 'Coat',
  Blazer: 'Blazer',
  'Sleeveless Jacket': 'Other',
  Vest: 'Other',
  'Vest Jacket': 'Other',
  'Vest Style Jacket': 'Other',
  'Puffer Vest': 'Other',
  'Non-knit outerwear vest': 'Other',
  Poncho: 'Other',
  Kimono: 'Other',
  'Unknown outerwear': 'Other',
};
const cases = [
  ...Object.entries({
    half: 'short sleeve',
    'half sleeve': 'short sleeve',
    '3/4': 'long sleeve',
    '3/4 sleeve': 'long sleeve',
  }).map(([sleeve_length, normalized]) => [
    { sub_category: 'Other', sleeve_length },
    { sleeve_length: normalized },
  ]),
  ...Object.entries(aliases).map(([sub_category, normalized]) => [
    { sub_category },
    { sub_category: normalized },
  ]),
  [{ sub_category: 'Other', sleeve_length: 'long sleeve' }, { sleeve_length: 'long sleeve' }],
  [{ sub_category: 'Coat', fit: 'slim' }, { fit: 'slim' }],
  [{ sub_category: 'Coat', item_length: 'cropped' }, { item_length: 'cropped' }],
  [
    { sub_category: 'Jacket', sleeve_length: 'sleeveless' },
    { sub_category: 'Other', sleeve_length: 'sleeveless' },
  ],
  [{ fit: 'fitted' }, { fit: 'slim' }],
  [{ fit: 'flowy' }, { fit: undefined }],
  [{ fit: 'tailored' }, { fit: 'tailored' }],
  [{ sleeve_length: 'long' }, { sleeve_length: undefined }],
  [{ sleeve_length: '3/4' }, { sleeve_length: undefined }],
  [{ pattern: 'denim' }, { pattern: undefined }],
  [{ pattern: 'striped' }, { pattern: 'stripes' }],
  [{ pattern: 'graphic' }, { pattern: 'graphic / printed' }],
  [{ sub_category: 'Coat', pattern: 'stripes' }, { pattern: 'stripes' }],
];
for (const [input, output] of cases) {
  const original = { ...base, ...input },
    before = JSON.stringify(original),
    normalized = t.normalizeJacketsItem(original);
  assert.equal(JSON.stringify(original), before);
  for (const [key, value] of Object.entries(output)) assert.deepEqual(normalized[key], value);
  assert.equal(normalized.legacy_jackets_attributes, undefined);
  assert.deepEqual(t.normalizeJacketsItem(normalized), normalized);
  assert.equal(normalized.texture_material, undefined);
}
for (const category of Object.keys(baseline)) {
  const item = { ...base, category };
  assert.equal(t.normalizeJacketsItem(item), item);
}
let stored = JSON.stringify([
    {
      ...base,
      sub_category: 'Leather Jacket',
      sleeve_length: 'halter',
      fit: 'fitted',
      pattern: 'denim',
    },
  ]),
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
assert.equal(read.sub_category, 'Jacket');
assert.equal(read.fit, 'slim');
assert.equal(read.sleeve_length, undefined);
assert.equal(read.pattern, undefined);
assert.equal(read.legacy_jackets_attributes, undefined);
t.getLocalItems();
assert.equal(writes, 1);
for (const category of ['outerwear', 'jackets & coats', 'jackets and coats']) {
  const backup = stored;
  stored = JSON.stringify([{ ...base, category, sub_category: 'Puffer Jacket', fit: 'slim' }]);
  writes = 0;
  const normalized = t.getLocalItems()[0];
  assert.equal(writes, 1);
  assert.equal(JSON.parse(stored)[0].category, 'jackets-coats');
  assert.equal(normalized.category, 'jackets-coats');
  assert.equal(normalized.sub_category, 'Coat');
  assert.equal(normalized.fit, 'slim');
  stored = backup;
}
t.updateLocalItem('jacket', { notes: 'Updated' });
assert.equal(JSON.parse(stored)[0].sub_category, 'Jacket');
t.updateLocalItem('jacket', { fit: undefined });
assert.equal(JSON.parse(stored)[0].fit, undefined);
const added = t.addLocalItem({ ...base, sub_category: 'Coat', pattern: 'printed' });
assert.equal(t.getLocalItems().find((item) => item.id === added.id).pattern, 'graphic / printed');
const ai = t.normalizeAITags({
  category: 'jackets-coats',
  subCategory: 'Puffer Jacket',
  fit: 'regular',
  itemLength: 'cropped',
  sleeveLength: 'long',
  pattern: 'printed',
  colors: ['blue'],
  style: 'cozy',
  season: 'winter',
});
assert.equal(ai.subCategory, 'Coat');
assert.equal(ai.sleeveLength, '');
assert.equal(ai.pattern, 'graphic / printed');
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
const fields = load('src/components/JacketsAttributeFields.tsx', deps);
deps['./JacketsAttributeFields'] = fields;
for (const name of ['Top', 'Bottom', 'Dress', 'Shoe', 'Knitwear'])
  deps[`./${name}AttributeFields`] = load(`src/components/${name}AttributeFields.tsx`, deps);
function nodes(root) {
  return React.isValidElement(root)
    ? [
        root,
        ...React.Children.toArray(
          root.type === fields.JacketsAttributeFields
            ? fields.JacketsAttributeFields(root.props)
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
      const data = { ...base, sub_category: type, sleeve_length: e.sleeves[0] };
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
        states[1] = { ...states[1], ...data, sleeve_length: data.sleeve_length || '' };
      }
      const controls = nodes(render());
      const order = controls
        .filter((n) =>
          ['Fit', 'Item length', 'Sleeve length', 'Pattern'].includes(n.props.ariaLabel),
        )
        .map((n) => n.props.ariaLabel);
      assert.deepEqual(order, [
        'Fit',
        'Item length',
        ...(e.sleeves.length ? ['Sleeve length'] : []),
        'Pattern',
      ]);
      for (const [aria, values] of [
        ['Fit', e.fits],
        ['Item length', lengths],
        ['Sleeve length', e.sleeves],
        ['Pattern', e.patterns],
      ]) {
        const control = controls.find((n) => n.props.ariaLabel === aria);
        if (values.length)
          assert.deepEqual(
            control.props.options.filter((o) => o.value).map((o) => o.value),
            values,
          );
        else assert.equal(control, undefined);
      }
      for (const forbidden of [
        'Texture / material',
        'Closure',
        'Hood',
        'Neckline',
        'Collar',
        'Shoulder / neck style',
        'Rise',
        'Heel height',
      ])
        assert.equal(
          controls.some((n) => n.props.ariaLabel === forbidden),
          false,
        );
      await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
      assert.ok(saved);
      assert.equal(saved.fit, data.fit);
      assert.equal(saved.item_length, data.item_length);
      assert.equal(saved.sleeve_length, data.sleeve_length);
      assert.equal(saved.pattern, data.pattern);
      assert.equal(saved.name, data.name);
      assert.deepEqual(saved.colors, data.colors);
      const changeType = controls.find((n) => n.props.ariaLabel === 'Type').props.onChange;
      states[formIndex].sleeve_length = 'long sleeve';
      changeType('Other');
      assert.equal(states[formIndex].sleeve_length, 'long sleeve');
      states[formIndex].fit = 'slim';
      states[formIndex].pattern = 'stripes';
      changeType('Coat');
      assert.equal(states[formIndex].fit, 'slim');
      assert.equal(states[formIndex].pattern, 'stripes');
    }
    if (kind === 'Edit') {
      states = [];
      index = 0;
      let saved;
      const controls = nodes(
        Component({
          item: {
            ...base,
            sub_category: 'Denim Jacket',
            sleeve_length: 'halter',
            pattern: 'denim',
          },
          onClose() {},
          onSave: async (value) => {
            saved = value;
          },
        }),
      );
      await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
      assert.equal(saved.sub_category, 'Jacket');
      assert.equal(saved.sleeve_length, undefined);
      assert.equal(saved.legacy_jackets_attributes, undefined);
      assert.equal(saved.pattern, undefined);
    }
  }
  const { FilterBar } = load('src/components/FilterBar.tsx', deps);
  assert.deepEqual(
    nodes(
      FilterBar({
        filters: {
          category: 'jackets-coats',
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
  for (const [type, e] of Object.entries(expected)) {
    states = [];
    index = 0;
    const details = nodes(
      ItemDetailsModal({
        item: { ...base, sub_category: type },
        onClose() {},
        onEdit() {},
        onStyle() {},
        onStyleWithAI() {},
      }),
    );
    assert.deepEqual(
      details
        .filter((n) => ['Fit', 'Item Length', 'Sleeve Length', 'Pattern'].includes(n.props.label))
        .map((n) => n.props.label),
      ['Fit', 'Item Length', ...(e.sleeves.length ? ['Sleeve Length'] : []), 'Pattern'],
    );
    assert.equal(
      details.some((n) => n.props.label === 'Texture / Material'),
      false,
    );
  }
  console.log(
    'PASS all 4 Jackets & Coats Types, exact fit/length/sleeve/pattern lists, Add/Edit order/visibility/saves/type changes, filter/details, legacy aliases without archives, one-time cleanup on read, persistence and AI normalization.',
  );
  console.log('PASS every other category matches the pre-change taxonomy snapshot.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
