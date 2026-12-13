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
const t = load('src/lib/wardrobe.ts');
const categoryRules = load('src/lib/knitwearTaxonomy.ts');
const fits = ['slim', 'regular', 'loose', 'oversized'];
const lengths = ['cropped', 'regular', 'long'];
const sleeves = ['sleeveless', 'short sleeve', 'long sleeve'];
const knitPatterns = [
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
const sweatPatterns = knitPatterns;
const expected = {
  Sweater: { sleeves: [], patterns: knitPatterns },
  Sweatshirt: { sleeves: [], patterns: sweatPatterns },
  Hoodie: { sleeves: [], patterns: sweatPatterns },
  Cardigan: { sleeves: [], patterns: knitPatterns },
  'Knit Vest': { sleeves: [], patterns: knitPatterns },
  Other: { sleeves, patterns: knitPatterns },
};
assert.deepEqual(t.getTypeOptions('knitwear'), Object.keys(expected));
for (const [type, e] of Object.entries(expected)) {
  assert.deepEqual(categoryRules.getKnitwearTypeRules(type), { fits, lengths, ...e });
  assert.deepEqual(t.getFitOptions('knitwear', type), fits);
  assert.deepEqual(t.getItemLengthOptions('knitwear', type), lengths);
  assert.deepEqual(t.getSleeveOptions('knitwear', type), e.sleeves);
  assert.equal(t.itemTypeHasSleeveLength('knitwear', type), Boolean(e.sleeves.length));
  assert.deepEqual(t.getPatternOptions('knitwear', type), e.patterns);
  for (const fn of [
    t.getShoulderNeckOptions,
    t.getTextureMaterialOptions,
    t.getRiseOptions,
    t.getHeelHeightOptions,
  ])
    assert.deepEqual(fn('knitwear', type), []);
  assert.equal(
    t.getValidSleeveLength('knitwear', 'sleeveless', type),
    type === 'Other' ? 'sleeveless' : '',
  );
  assert.equal(t.getValidFit('knitwear', type, 'flowy'), '');
  assert.equal(t.getValidFit('knitwear', type, 'tailored'), '');
}
const baseline = JSON.parse(
  fs.readFileSync('scripts/knitwear-other-categories-baseline.json', 'utf8'),
);
for (const [category, types] of Object.entries(baseline)) {
  if (category === 'jackets-coats') continue; // Covered by the Jackets & Coats regression suite.
  assert.deepEqual(t.getTypeOptions(category), Object.keys(types).filter(Boolean));
  for (const [type, e] of Object.entries(types))
    assert.deepEqual(
      {
        patterns: t.getPatternOptions(category, type),
        lengths: t.getItemLengthOptions(category, type),
        fits: t.getFitOptions(category, type),
        sleeves: t.getSleeveOptions(category, type),
        shoulders: t.getShoulderNeckOptions(category, type),
        textures: t.getTextureMaterialOptions(category, type),
        rises: t.getRiseOptions(category, type),
        heels: t.getHeelHeightOptions(category, type),
        hasSleeves: t.itemTypeHasSleeveLength(category, type),
      },
      e,
    );
}
const base = {
  id: 'knit',
  user_id: null,
  name: 'Knit',
  category: 'knitwear',
  sub_category: 'Sweater',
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
  Pullover: 'Sweater',
  Jumper: 'Sweater',
  'Knit Sweater': 'Sweater',
  'Knitted Jumper': 'Sweater',
  'Pullover/Jumper': 'Sweater',
  'Hooded Sweatshirt': 'Hoodie',
  'Knit Cardigan': 'Cardigan',
  'Sweater Vest': 'Knit Vest',
  'Knitted Vest': 'Knit Vest',
  Poncho: 'Other',
};
const cases = [
  ...Object.entries(aliases).map(([sub_category, normalized]) => [
    { sub_category },
    { sub_category: normalized },
  ]),
  [{ sub_category: 'Knit Vest', sleeve_length: 'sleeveless' }, { sleeve_length: undefined }],
  [{ sub_category: 'Other', sleeve_length: 'long sleeve' }, { sleeve_length: 'long sleeve' }],
  [{ sub_category: 'Sweater', sleeve_length: 'sleeveless' }, { sleeve_length: undefined }],
  [{ fit: 'fitted' }, { fit: 'slim' }],
  [{ fit: 'flowy' }, { fit: undefined }],
  [{ fit: 'tailored' }, { fit: undefined }],
  [{ sleeve_length: 'long' }, { sleeve_length: undefined }],
  [{ sleeve_length: '3/4' }, { sleeve_length: undefined }],
  [{ pattern: 'knit / ribbed' }, { pattern: undefined }],
  [{ pattern: 'lace' }, { pattern: undefined }],
  [{ pattern: 'denim' }, { pattern: undefined }],
  [{ pattern: 'polka dots' }, { pattern: 'polka dots' }],
  [{ pattern: 'striped' }, { pattern: 'stripes' }],
  [{ sub_category: 'Hoodie', pattern: 'printed' }, { pattern: 'graphic / printed' }],
  [{ sub_category: 'Sweater', pattern: 'printed' }, { pattern: 'graphic / printed' }],
];
for (const [input, output] of cases) {
  const original = { ...base, ...input },
    before = JSON.stringify(original),
    normalized = t.normalizeKnitwearItem(original);
  assert.equal(JSON.stringify(original), before);
  for (const [key, value] of Object.entries(output)) assert.deepEqual(normalized[key], value);
  for (const key of ['sub_category', 'fit', 'item_length', 'sleeve_length', 'pattern'])
    if (original[key] && normalized[key] !== original[key])
      assert.equal(normalized.legacy_knitwear_attributes[key], original[key]);
  assert.deepEqual(t.normalizeKnitwearItem(normalized), normalized);
  assert.equal(normalized.texture_material, undefined);
}
for (const category of Object.keys(baseline)) {
  const item = { ...base, category };
  assert.equal(t.normalizeKnitwearItem(item), item);
}
let stored = JSON.stringify([
    {
      ...base,
      sub_category: 'Sweater Vest',
      sleeve_length: 'sleeveless',
      fit: 'fitted',
      pattern: 'knit / ribbed',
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
const raw = stored,
  read = t.getLocalItems()[0];
assert.equal(writes, 0);
assert.equal(stored, raw);
assert.equal(read.sub_category, 'Sweater Vest');
assert.equal(read.fit, 'fitted');
const view = t.normalizeKnitwearItem(read);
assert.equal(view.sub_category, 'Knit Vest');
assert.equal(view.fit, 'slim');
assert.equal(view.legacy_knitwear_attributes.sleeve_length, 'sleeveless');
assert.equal(view.legacy_knitwear_attributes.pattern, 'knit / ribbed');
t.updateLocalItem('knit', { notes: 'Updated' });
assert.equal(JSON.parse(stored)[0].sub_category, 'Sweater Vest');
t.updateLocalItem('knit', { fit: undefined });
assert.equal(JSON.parse(stored)[0].fit, undefined);
const added = t.addLocalItem({ ...base, sub_category: 'Hoodie', pattern: 'printed' });
assert.equal(t.getLocalItems().find((item) => item.id === added.id).pattern, 'printed');
const ai = t.normalizeAITags({
  category: 'knitwear',
  subCategory: 'Hooded Sweatshirt',
  fit: 'regular',
  itemLength: 'cropped',
  sleeveLength: 'long',
  pattern: 'printed',
  colors: ['blue'],
  style: 'cozy',
  season: 'winter',
});
assert.equal(ai.subCategory, 'Hoodie');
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
deps['./JacketsAttributeFields'] = load('src/components/JacketsAttributeFields.tsx', deps);
const fields = load('src/components/KnitwearAttributeFields.tsx', deps);
deps['./KnitwearAttributeFields'] = fields;
for (const name of ['Top', 'Bottom', 'Dress', 'Shoe'])
  deps[`./${name}AttributeFields`] = load(`src/components/${name}AttributeFields.tsx`, deps);
function nodes(root) {
  return React.isValidElement(root)
    ? [
        root,
        ...React.Children.toArray(
          root.type === fields.KnitwearAttributeFields
            ? fields.KnitwearAttributeFields(root.props)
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
        ['Fit', fits],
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
      changeType('Knit Vest');
      assert.equal(states[formIndex].sleeve_length, '');
      states[formIndex].sleeve_length = 'long sleeve';
      changeType('Other');
      assert.equal(states[formIndex].sleeve_length, 'long sleeve');
      states[formIndex].pattern = 'floral';
      changeType('Sweatshirt');
      assert.equal(states[formIndex].pattern, 'floral');
      states[formIndex].pattern = 'printed';
      changeType('Sweater');
      assert.equal(states[formIndex].pattern, 'graphic / printed');
    }
    if (kind === 'Edit') {
      states = [];
      index = 0;
      let saved;
      const controls = nodes(
        Component({
          item: {
            ...base,
            sub_category: 'Knitted Vest',
            sleeve_length: 'sleeveless',
            pattern: 'lace',
          },
          onClose() {},
          onSave: async (value) => {
            saved = value;
          },
        }),
      );
      await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
      assert.equal(saved.sub_category, 'Knit Vest');
      assert.equal(saved.sleeve_length, undefined);
      assert.equal(saved.legacy_knitwear_attributes.sub_category, 'Knitted Vest');
      assert.equal(saved.legacy_knitwear_attributes.pattern, 'lace');
    }
  }
  const { FilterBar } = load('src/components/FilterBar.tsx', deps);
  assert.deepEqual(
    nodes(
      FilterBar({
        filters: {
          category: 'knitwear',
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
    'PASS all 6 Knitwear Types, exact fit/length/sleeve/pattern lists, Add/Edit order/visibility/saves/type changes, filter/details, legacy aliases and displaced-value archival, non-writing reads, persistence and AI normalization.',
  );
  console.log('PASS every other category matches the pre-change taxonomy snapshot.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
