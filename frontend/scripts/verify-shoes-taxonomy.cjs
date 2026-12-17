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
const shoeRules = load('src/lib/shoesTaxonomy.ts');
assert.deepEqual(shoeRules.BOOT_LENGTH_OPTIONS, [
  'ankle',
  'mid calf',
  'knee high',
  'over the knee',
]);
assert.deepEqual(shoeRules.getShoeBootLengthOptions('Boots'), shoeRules.BOOT_LENGTH_OPTIONS);
assert.deepEqual(shoeRules.getShoeBootLengthOptions('Heels'), []);

const full = ['flat', 'low heel', 'mid heel', 'high heel', 'platform'];
const expected = {
  Sneakers: ['flat', 'platform'],
  Sandals: ['flat', 'platform'],
  Heels: ['low heel', 'mid heel', 'high heel'],
  'Ballet Flats': [],
  Boots: full,
  Loafers: ['flat', 'platform'],
  'Flip Flops': ['flat', 'platform'],
  Mules: ['flat', 'platform'],
  Other: full,
};
const patterns = ['solid', 'animal print', 'sequins / glitter', 'other'];
assert.deepEqual(t.getTypeOptions('shoes'), Object.keys(expected));
assert.equal(t.getTypeOptions('shoes').includes('Platform'), false);
assert.deepEqual(t.HEEL_HEIGHT_OPTIONS, full);
for (const [type, heels] of Object.entries(expected)) {
  assert.deepEqual(shoeRules.SHOE_RULES[type.toLowerCase()], {
    patterns,
    heels,
    bootLengths: type === 'Boots' ? ['ankle', 'mid calf', 'knee high', 'over the knee'] : [],
  });
  assert.deepEqual(t.getHeelHeightOptions('shoes', type), heels);
  assert.deepEqual(
    t.getBootLengthOptions('shoes', type),
    type === 'Boots' ? ['ankle', 'mid calf', 'knee high', 'over the knee'] : [],
  );
  assert.deepEqual(t.getPatternOptions('shoes', type), patterns);
  assert.deepEqual(t.getFitOptions('shoes', type), []);
  assert.deepEqual(t.getSleeveOptions('shoes', type), []);
  assert.deepEqual(t.getItemLengthOptions('shoes', type), []);
  assert.deepEqual(t.getRiseOptions('shoes', type), []);
  for (const height of full)
    assert.equal(t.getValidHeelHeight('shoes', type, height), heels.includes(height) ? height : '');
}
for (const [input, output] of [
  [undefined, ''],
  ['', ''],
  ['flat', 'flat'],
  ['low', 'low heel'],
  ['mid', 'mid heel'],
  ['high', 'high heel'],
  [' HIGH HEEL ', 'high heel'],
  ['platform', 'platform'],
  ['stiletto', ''],
  ['low heels', ''],
])
  assert.equal(t.normalizeHeelHeight(input), output);
const baseline = JSON.parse(
  fs.readFileSync('scripts/shoes-other-categories-baseline.json', 'utf8'),
);
for (const [category, types] of Object.entries(baseline)) {
  if (category === 'jackets-coats') continue; // Covered by the Jackets & Coats regression suite.
  if (['bags', 'knitwear'].includes(category)) continue; // Covered by the Bags specification/regression suite.
  assert.deepEqual(t.getTypeOptions(category), Object.keys(types).filter(Boolean));
  for (const [type, e] of Object.entries(types)) {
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
    assert.deepEqual(t.getHeelHeightOptions(category, type), []);
  }
}
const base = {
  id: 'shoe',
  user_id: null,
  name: 'Shoes',
  category: 'shoes',
  sub_category: 'Boots',
  brand: 'Brand',
  notes: 'Notes',
  favorite: true,
  image_url: 'image',
  color: 'black',
  colors: ['black'],
  style: ['classic'],
  season: ['winter'],
  created_at: '2026-11-01',
  pattern: 'solid',
  heel_height: 'high heel',
};
const cases = [
  [
    { sub_category: undefined, shoe_type: 'Boots', heel_height: 'high' },
    { sub_category: 'Boots', shoe_type: undefined, heel_height: 'high heel' },
  ],
  [
    { sub_category: 'Sneakers', shoe_type: 'Heels' },
    { sub_category: 'Sneakers', shoe_type: undefined, heel_height: undefined },
  ],
  [
    { sub_category: 'Pumps', heel_height: 'low' },
    { sub_category: 'Heels', heel_height: 'low heel' },
  ],
  [
    { sub_category: 'ankle boots', heel_height: 'mid' },
    { sub_category: 'Boots', heel_height: 'mid heel' },
  ],
  [
    { sub_category: 'Flip-Flops', heel_height: 'platform' },
    { sub_category: 'Flip Flops', heel_height: 'platform' },
  ],
  [
    { sub_category: 'mule', heel_height: 'platform' },
    { sub_category: 'Mules', heel_height: 'platform' },
  ],
  [
    { sub_category: 'platform sandals', heel_height: undefined },
    { sub_category: 'Sandals', heel_height: 'platform' },
  ],
  [
    { sub_category: 'Platform', heel_height: undefined },
    { sub_category: 'Other', heel_height: 'platform' },
  ],
  [
    { sub_category: 'Other', shoe_type: 'Mules', heel_height: 'high' },
    { sub_category: 'Other', shoe_type: undefined, heel_height: 'high heel' },
  ],
  [
    { sub_category: 'unknown previous type', shoe_type: 'Loafers', heel_height: 'platform' },
    { sub_category: 'Loafers', shoe_type: undefined, heel_height: 'platform' },
  ],
  [
    { sub_category: 'unknown previous type', heel_height: 'low' },
    { sub_category: 'Other', heel_height: 'low heel' },
  ],
  [
    { sub_category: 'Boots', heel_height: 'stiletto' },
    { sub_category: 'Boots', heel_height: undefined },
  ],
  [{ sub_category: 'Heels', heel_height: 'platform' }, { heel_height: undefined }],
  [{ sub_category: 'Heels', heel_height: 'flat' }, { heel_height: undefined }],
  [{ sub_category: 'Ballet Flats', heel_height: 'flat' }, { heel_height: undefined }],
  [{ pattern: 'floral' }, { pattern: undefined }],
];
for (const [input, output] of cases) {
  const original = { ...base, ...input },
    before = JSON.stringify(original),
    normalized = t.normalizeShoesItem(original);
  assert.equal(JSON.stringify(original), before);
  for (const [key, value] of Object.entries(output)) assert.deepEqual(normalized[key], value);
  assert.equal(normalized.legacy_shoe_attributes, undefined);
  assert.deepEqual(t.normalizeShoesItem(normalized), normalized);
}
for (const category of Object.keys(baseline)) {
  const item = { ...base, category };
  assert.equal(t.normalizeShoesItem(item), item);
}
let stored = JSON.stringify([
    {
      ...base,
      sub_category: undefined,
      shoe_type: 'Ballet Flats',
      heel_height: 'flat',
      fit: 'fitted',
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
const item = t.getLocalItems()[0];
assert.equal(writes, 1);
assert.equal(item.fit, undefined);
assert.equal(item.sub_category, 'Ballet Flats');
assert.equal(item.shoe_type, undefined);
assert.equal(item.heel_height, undefined); // Ballet Flats have no heel height.
t.getLocalItems();
assert.equal(writes, 1);
t.updateLocalItem('shoe', { notes: 'Updated' });
let persisted = JSON.parse(stored)[0];
assert.equal(persisted.sub_category, 'Ballet Flats');
assert.equal(persisted.heel_height, undefined);
assert.equal(persisted.notes, 'Updated');
const ai = t.normalizeAITags({
  category: 'shoes',
  subCategory: 'platform sneakers',
  heelHeight: 'platform',
  colors: ['black'],
  pattern: 'animal print',
  fit: '',
  itemLength: '',
  sleeveLength: '',
  style: 'casual',
  season: 'summer',
});
assert.equal(ai.subCategory, 'Sneakers');
assert.equal(ai.heelHeight, 'platform');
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
const fields = load('src/components/ShoeAttributeFields.tsx', deps);
deps['./ShoeAttributeFields'] = fields;
deps['./TopAttributeFields'] = load('src/components/TopAttributeFields.tsx', deps);
deps['./BottomAttributeFields'] = load('src/components/BottomAttributeFields.tsx', deps);
deps['./DressAttributeFields'] = load('src/components/DressAttributeFields.tsx', deps);
deps['./KnitwearAttributeFields'] = load('src/components/KnitwearAttributeFields.tsx', deps);
function nodes(root) {
  return React.isValidElement(root)
    ? [
        root,
        ...React.Children.toArray(
          root.type === fields.ShoeAttributeFields
            ? fields.ShoeAttributeFields(root.props)
            : root.props.children,
        ).flatMap(nodes),
      ]
    : [];
}
(async () => {
  const Upload = load('src/components/UploadModal.tsx', deps).UploadModal;
  for (const [subCategory, value, expectedValue] of [
    ['ankle boots', ' MID CALF ', 'mid calf'],
    ['Boots', 'invalid', ''],
    ['Sneakers', 'ankle', ''],
    ['Other', 'knee high', ''],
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
    states[11] = { ...ai, subCategory, bootLength: value, bagSize: 'invalid' };
    states[12] = 'use';
    nodes(render())
      .find(
        (n) =>
          n.type === 'button' &&
          React.Children.toArray(n.props.children).includes('Use These Tags'),
      )
      .props.onClick();
    assert.equal(states[0], 'review');
    assert.equal(states[1].boot_length, expectedValue);
    assert.equal(states[1].bag_size, '');
    await nodes(render())
      .find((n) => n.type === 'form')
      .props.onSubmit({ preventDefault() {} });
    assert.ok(saved);
    assert.equal(saved.boot_length, expectedValue || undefined);
    assert.equal(saved.bag_size, undefined);
  }
  for (const kind of ['Upload', 'Edit']) {
    const name = kind === 'Upload' ? 'UploadModal' : 'EditItemModal',
      Component = load(`src/components/${name}.tsx`, deps)[name];
    for (const [type, heels] of Object.entries(expected)) {
      states = [];
      let saved;
      const data = { ...base, sub_category: type, heel_height: heels[0] };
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
        states[1] = { ...states[1], ...data, heel_height: data.heel_height || '' };
      }
      const controls = nodes(render());
      const order = controls
        .filter((n) => ['Heel height', 'Pattern'].includes(n.props.ariaLabel))
        .map((n) => n.props.ariaLabel);
      assert.deepEqual(order, [...(heels.length ? ['Heel height'] : []), 'Pattern']);
      const heelControl = controls.find((n) => n.props.ariaLabel === 'Heel height');
      if (heels.length)
        assert.deepEqual(
          heelControl.props.options.filter((o) => o.value).map((o) => o.value),
          heels,
        );
      else assert.equal(heelControl, undefined);
      assert.deepEqual(
        controls
          .find((n) => n.props.ariaLabel === 'Pattern')
          .props.options.filter((o) => o.value)
          .map((o) => o.value),
        patterns,
      );
      for (const forbidden of [
        'Fit',
        'Item length',
        'Sleeve length',
        'Shoulder / neck style',
        'Rise',
        'Texture / material',
        'Toe shape',
        'Shaft height',
        'Closure',
        'Width',
        'Sole type',
      ])
        assert.equal(
          controls.some((n) => n.props.ariaLabel === forbidden),
          false,
        );
      const boot = controls.find((n) => n.props.ariaLabel === 'Boot length');
      assert.equal(Boolean(boot), type === 'Boots');
      if (boot) {
        assert.deepEqual(
          boot.props.options.filter((o) => o.value).map((o) => o.value),
          ['ankle', 'mid calf', 'knee high', 'over the knee'],
        );
        boot.props.onChange('mid calf');
      }
      await nodes(render())
        .find((n) => n.type === 'form')
        .props.onSubmit({ preventDefault() {} });
      assert.ok(saved);
      assert.equal(saved.boot_length, type === 'Boots' ? 'mid calf' : undefined);
      assert.equal(saved.heel_height, heels[0]);
      assert.equal(saved.sub_category, type);
      assert.equal(saved.pattern, 'solid');
      assert.equal(saved.name, data.name);
      assert.deepEqual(saved.colors, data.colors);
      controls.find((n) => n.props.ariaLabel === 'Type').props.onChange('Ballet Flats');
      assert.equal(states[formIndex].heel_height, '');
      assert.equal(states[formIndex].boot_length, '');
      states[formIndex].heel_height = 'platform';
      controls.find((n) => n.props.ariaLabel === 'Type').props.onChange('Heels');
      assert.equal(states[formIndex].heel_height, '');
      states[formIndex].heel_height = 'high heel';
      controls.find((n) => n.props.ariaLabel === 'Type').props.onChange('Sneakers');
      assert.equal(states[formIndex].heel_height, '');
      states[formIndex].heel_height = 'platform';
      controls.find((n) => n.props.ariaLabel === 'Category').props.onChange('bags');
      assert.equal(states[formIndex].heel_height, '');
    }
    if (kind === 'Edit') {
      states = [];
      index = 0;
      let saved;
      const controls = nodes(
        Component({
          item: { ...base, sub_category: 'Heels', shoe_type: 'Pumps', heel_height: 'platform' },
          onClose() {},
          onSave: async (value) => {
            saved = value;
          },
        }),
      );
      await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
      assert.equal(saved.heel_height, undefined);
      assert.equal(saved.legacy_shoe_attributes, undefined);
      assert.equal(saved.shoe_type, undefined);
    }
  }
  const { FilterBar } = load('src/components/FilterBar.tsx', deps);
  assert.deepEqual(
    nodes(
      FilterBar({
        filters: {
          category: 'shoes',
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
      item: {
        ...base,
        sub_category: undefined,
        shoe_type: 'Boots',
        heel_height: 'low',
        boot_length: 'knee high',
      },
      onClose() {},
      onEdit() {},
      onStyle() {},
      onStyleWithAI() {},
    }),
  );
  assert.equal(details.find((n) => n.props.label === 'Type').props.value, 'Boots');
  assert.equal(details.find((n) => n.props.label === 'Boot Length').props.value, 'knee high');
  assert.equal(details.find((n) => n.props.label === 'Heel Height').props.value, 'low heel');
  assert.equal(
    details.some((n) => n.props.label === 'Shoe Type'),
    false,
  );
  assert.deepEqual(
    details
      .filter((n) => ['Heel Height', 'Pattern'].includes(n.props.label))
      .map((n) => n.props.label),
    ['Heel Height', 'Pattern'],
  );
  console.log(
    'PASS all 9 Shoes Types, heel and pattern values, Add/Edit field order and visibility, save/type changes, filters/details, legacy shoe_type/type/height mapping without archives, one-time cleanup on read, persistence and AI normalization.',
  );
  console.log(
    'PASS every non-Shoes option list matches its pre-change snapshot; general heel normalization retains its existing outputs.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
