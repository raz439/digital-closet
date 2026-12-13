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
  const resolve = (id) =>
    overrides[id] ??
    (id.startsWith('.')
      ? load(path.resolve(path.dirname(file), id + '.ts'), overrides)
      : require(id));
  new Function('require', 'module', 'exports', code)(resolve, module, module.exports);
  return module.exports;
}
const t = load('src/lib/wardrobe.ts');
const rules = load('src/lib/topsTaxonomy.ts');
const accessoryRules = load('src/lib/accessoriesTaxonomy.ts');
assert.deepEqual(accessoryRules.ACCESSORY_TYPES, [
  'Belt',
  'Scarf',
  'Hat',
  'Sunglasses',
  'Jewelry',
  'Watch',
  'Hair Accessories',
  'Gloves & Socks',
  'Other',
]);
for (const type of accessoryRules.ACCESSORY_TYPES) {
  assert.deepEqual(
    accessoryRules.ACCESSORY_RULES[type.toLowerCase()].patterns,
    ['Jewelry', 'Watch'].includes(type)
      ? []
      : ['solid', 'animal print', 'sequins / glitter', 'other'],
  );
  assert.deepEqual(
    t.getPatternOptions('accessories', type),
    ['Jewelry', 'Watch'].includes(type)
      ? []
      : ['solid', 'animal print', 'sequins / glitter', 'other'],
  );
}

const expected = {
  'T-Shirt': {
    sleeves: [],
    lengths: ['cropped', 'regular', 'long'],
    fits: ['slim', 'regular', 'loose', 'oversized'],
    shoulders: [],
  },
  'Tank Top': {
    sleeves: [],
    lengths: ['cropped', 'regular', 'long'],
    fits: ['slim', 'regular', 'loose', 'flowy'],
    shoulders: [],
  },
  'Button-Up Shirt': {
    sleeves: ['short sleeve', 'long sleeve'],
    lengths: ['cropped', 'regular', 'long'],
    fits: ['slim', 'regular', 'loose', 'oversized'],
    shoulders: [],
  },
  'Long Sleeve Top': {
    sleeves: [],
    lengths: ['cropped', 'regular', 'long'],
    fits: ['slim', 'regular', 'loose', 'oversized', 'flowy'],
    shoulders: [],
  },
  Bodysuit: {
    sleeves: ['sleeveless', 'short sleeve', 'long sleeve'],
    lengths: [],
    fits: ['slim', 'regular', 'flowy'],
    shoulders: [],
  },
  Strapless: {
    sleeves: [],
    lengths: ['cropped', 'regular', 'long'],
    fits: ['slim', 'regular', 'loose', 'flowy'],
    shoulders: [],
  },
  Other: {
    sleeves: ['sleeveless', 'short sleeve', 'long sleeve'],
    lengths: ['cropped', 'regular', 'long'],
    fits: ['slim', 'regular', 'loose', 'oversized', 'flowy'],
    shoulders: [],
  },
};
assert.deepEqual(t.getTypeOptions('tops'), Object.keys(expected));
for (const [type, e] of Object.entries(expected)) {
  const { patterns, ...direct } = rules.getTopTypeRules(type);
  assert.deepEqual(direct, e);
  assert.deepEqual(patterns, [
    'solid',
    'stripes',
    'floral',
    'plaid',
    'animal print',
    'graphic / printed',
    'polka dots',
    'sequins / glitter',
    'other',
  ]);
  assert.deepEqual(t.getSleeveOptions('tops', type), e.sleeves);
  assert.equal(t.itemTypeHasSleeveLength('tops', type), e.sleeves.length > 0);
  assert.deepEqual(t.getItemLengthOptions('tops', type), e.lengths);
  assert.deepEqual(t.getFitOptions('tops', type), e.fits);
  assert.deepEqual(t.getShoulderNeckOptions('tops', type), e.shoulders);
  assert.deepEqual(t.getPatternOptions('tops', type), [
    'solid',
    'stripes',
    'floral',
    'plaid',
    'animal print',
    'graphic / printed',
    'polka dots',
    'sequins / glitter',
    'other',
  ]);
  for (const sleeve of ['halter', 'thin straps', 'strapless', 'one shoulder'])
    assert.equal(t.getValidSleeveLength('tops', sleeve, type), '');
}
assert.deepEqual(t.getTextureMaterialOptions('tops'), []);
const baseline = JSON.parse(fs.readFileSync('scripts/tops-other-categories-baseline.json', 'utf8'));
for (const [category, types] of Object.entries(baseline)) {
  if (['bottoms', 'dresses', 'shoes', 'bags', 'knitwear', 'jackets-coats'].includes(category))
    continue; // Covered by their own specification/regression suites.
  assert.deepEqual(t.getTypeOptions(category), Object.keys(types).filter(Boolean));
  for (const [type, e] of Object.entries(types)) {
    assert.deepEqual(t.getPatternOptions(category, type), e.patterns);
    assert.deepEqual(t.getItemLengthOptions(category, type), e.lengths);
    assert.deepEqual(t.getSleeveOptions(category, type), e.sleeves);
    assert.equal(t.itemTypeHasSleeveLength(category, type), e.hasSleeves);
    assert.deepEqual(t.getFitOptions(category, type), e.fit);
    assert.deepEqual(t.getTextureMaterialOptions(category), []);
    assert.deepEqual(t.getShoulderNeckOptions(category, type), []);
  }
}
const base = {
  id: 'test',
  name: 'Top',
  category: 'tops',
  sub_category: 'Blouse',
  image_url: 'test-image',
  colors: [],
  style: [],
  season: [],
  pattern: 'solid',
  fit: 'regular',
  sleeve_length: 'short sleeve',
  item_length: 'regular',
};
for (const [input, output] of [
  [{ sub_category: 'Halter Top' }, { sub_category: 'Tank Top' }],
  [
    { sub_category: 'Blouse', sleeve_length: 'strapless' },
    { sub_category: 'Blouse', sleeve_length: undefined },
  ],
  [
    { sub_category: 'Bodysuit', sleeve_length: 'halter' },
    { sub_category: 'Bodysuit', sleeve_length: undefined, item_length: undefined },
  ],
  [
    { sub_category: 'Bodysuit', sleeve_length: 'strapless' },
    { sub_category: 'Bodysuit', sleeve_length: undefined, item_length: undefined },
  ],
  [
    { sub_category: 'T-Shirt', sleeve_length: 'long sleeve' },
    { sub_category: 'Long Sleeve Top', sleeve_length: undefined },
  ],
  [
    { sub_category: 'Tank Top', sleeve_length: 'thin straps' },
    { sub_category: 'Tank Top', shoulder_neck_style: undefined, sleeve_length: undefined },
  ],
  [{ pattern: 'lace' }, { pattern: undefined, texture_material: undefined }],
  [{ pattern: 'denim' }, { pattern: undefined, texture_material: undefined }],
  [{ pattern: 'knit / ribbed' }, { pattern: undefined, texture_material: undefined }],
  [{ sub_category: 'T-Shirt', fit: 'flowy' }, { fit: undefined }],
  [
    { sub_category: 'strapless', sleeve_length: 'long sleeve' },
    { sub_category: 'Strapless', sleeve_length: undefined },
  ],
]) {
  const original = { ...base, ...input };
  const before = JSON.stringify(original);
  const normalized = t.normalizeTopsItem(original);
  assert.equal(JSON.stringify(original), before);
  for (const [key, value] of Object.entries(output)) assert.deepEqual(normalized[key], value);
  for (const [key, value] of Object.entries(input))
    if (normalized[key] !== value && value)
      assert.equal(normalized.legacy_top_attributes[key], value);
  assert.deepEqual(t.normalizeTopsItem(normalized), normalized);
}
const nonTop = { ...base, category: 'dresses', pattern: 'lace' };
assert.equal(t.normalizeTopsItem(nonTop), nonTop);
let stored = JSON.stringify([{ ...base, pattern: 'knit / ribbed' }]);
let writes = 0;
global.localStorage = {
  getItem: () => stored,
  setItem: (_, value) => {
    stored = value;
    writes++;
  },
};
assert.equal(t.getLocalItems()[0].pattern, 'knit / ribbed');
assert.equal(writes, 0);
t.saveLocalItems(t.getLocalItems());
assert.equal(JSON.parse(stored)[0].pattern, 'knit / ribbed');
const normalizedAI = t.normalizeAITags({
  category: 'tops',
  subCategory: 'Bodysuit',
  colors: ['red'],
  pattern: 'lace',
  fit: 'flowy',
  sleeveLength: 'halter',
  itemLength: 'long',
  style: 'elegant',
  season: 'summer',
});
assert.equal(normalizedAI.subCategory, 'Bodysuit');
assert.equal(normalizedAI.shoulderNeckStyle, undefined);
assert.equal(normalizedAI.textureMaterial, undefined);
assert.equal(normalizedAI.itemLength, '');
// Component-level tests exercise the actual form state, option lists, type changes and save callbacks.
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
  useId: () => 'test-dropdown',
};
const noop = () => null;
const deps = {
  react: hooks,
  '../lib/wardrobe': t,
  '../lib/topsTaxonomy': rules,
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
const fields = load('src/components/TopAttributeFields.tsx', deps);
deps['./JacketsAttributeFields'] = load('src/components/JacketsAttributeFields.tsx', deps);
deps['./TopAttributeFields'] = fields;
deps['./BottomAttributeFields'] = load('src/components/BottomAttributeFields.tsx', deps);
deps['./DressAttributeFields'] = load('src/components/DressAttributeFields.tsx', deps);
deps['./ShoeAttributeFields'] = load('src/components/ShoeAttributeFields.tsx', deps);
deps['./KnitwearAttributeFields'] = load('src/components/KnitwearAttributeFields.tsx', deps);
function nodes(root) {
  return React.isValidElement(root)
    ? [
        root,
        ...React.Children.toArray(
          root.type === fields.TopAttributeFields
            ? fields.TopAttributeFields(root.props)
            : root.props.children,
        ).flatMap(nodes),
      ]
    : [];
}
(async () => {
  for (const kind of ['Upload', 'Edit']) {
    const Component = load(
      `src/components/${kind}ItemModal.tsx`.replace('UploadItem', 'Upload'),
      deps,
    )[`${kind}ItemModal`.replace('UploadItem', 'Upload')];
    for (const [type, e] of Object.entries(expected)) {
      states = [];
      let saved;
      const props = {
        item: { ...base, sub_category: type },
        onClose() {},
        onSave: async (item) => {
          saved = item;
        },
      };
      const render = () => {
        index = 0;
        return Component(props);
      };
      let tree = render();
      const formIndex = kind === 'Upload' ? 1 : 0;
      if (kind === 'Upload') {
        states[0] = 'review';
        states[3] = 'test-image';
        states[formIndex] = {
          ...states[formIndex],
          ...base,
          sub_category: type,
          shoulder_neck_style: '',
          texture_material: ['satin'],
        };
      } else states[formIndex] = { ...states[formIndex], texture_material: ['satin'] };
      states[kind === 'Upload' ? 7 : 5] = ['Brown'];
      states[kind === 'Upload' ? 8 : 6] = false;
      tree = render();
      const controls = nodes(tree);
      assert.equal(
        controls.some((n) =>
          React.Children.toArray(n.props.children).some(
            (child) => typeof child === 'string' && child.includes('AI suggested:'),
          ),
        ),
        false,
      );
      const expectedOrder = [
        'Fit',
        ...(e.lengths.length ? ['Item length'] : []),
        ...(e.sleeves.length ? ['Sleeve length'] : []),
        ...(e.shoulders.length ? ['Shoulder / neck style'] : []),
        'Pattern',
      ];
      const actualOrder = controls
        .filter((n) => expectedOrder.includes(n.props.ariaLabel))
        .map((n) => n.props.ariaLabel);
      assert.deepEqual(actualOrder, expectedOrder, `${kind}/${type} field order`);
      const sleeve = controls.find((n) => n.props.ariaLabel === 'Sleeve length');
      const length = controls.find((n) => n.props.ariaLabel === 'Item length');
      assert.equal(Boolean(sleeve), e.sleeves.length > 0, `${kind}/${type} sleeves`);
      assert.equal(Boolean(length), e.lengths.length > 0, `${kind}/${type} length`);
      const fit = controls.find((n) => n.props.ariaLabel === 'Fit');
      assert.deepEqual(
        fit.props.options.slice(1).map((o) => o.value),
        e.fits,
      );
      const topFields = controls.find((n) => n.type === fields.TopAttributeFields);
      const topGrid = fields.TopAttributeFields(topFields.props);
      assert.equal(topGrid.props.className, 'grid grid-cols-1 gap-4 sm:grid-cols-2');
      const fieldNodes = nodes(topGrid);
      const texture = fieldNodes.find((n) => n.props.ariaLabel === 'Texture / material');
      assert.equal(texture, undefined);
      const shoulder = fieldNodes.find((n) => n.props.ariaLabel === 'Shoulder / neck style');
      const colorButtons = controls.filter(
        (n) => n.type === 'button' && nodes(n).some((child) => child.props.style?.backgroundColor),
      );
      assert.equal(colorButtons.length, t.COLOR_OPTIONS.length);
      for (const [i, color] of t.COLOR_OPTIONS.entries()) {
        const swatch = nodes(colorButtons[i]).find((n) => n.props.style?.backgroundColor);
        assert.equal(swatch.props.style.backgroundColor, color.hex);
        assert.ok(swatch.props.className.includes('rounded-full'));
        assert.ok(swatch.props.className.includes('border'));
      }
      colorButtons[0].props.onClick();
      const selectedWhite = nodes(render()).find(
        (n) =>
          n.type === 'button' &&
          nodes(n).some((child) => child.props.style?.backgroundColor === t.COLOR_OPTIONS[0].hex),
      );
      assert.ok(selectedWhite.props.className.includes('bg-stone-800'));
      assert.ok(states[formIndex].colors.includes('white'));
      assert.equal(Boolean(shoulder), e.shoulders.length > 0);
      await controls.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
      assert.ok(saved, `${kind}/${type} saved`);
      assert.deepEqual(
        saved.texture_material,
        kind === 'Edit' ? props.item.texture_material : undefined,
      );
      const typeControl = controls.find((n) => n.props.ariaLabel === 'Type');
      typeControl.props.onChange('Tank Top');
      tree = render();
      assert.equal(states[formIndex].sleeve_length, '');
      assert.equal(states[formIndex].shoulder_neck_style, '');
    }
    // Non-Tops retain their original order and visible color suggestion behavior.
    for (const category of ['bags', 'accessories']) {
      states = [];
      const formIndex = kind === 'Upload' ? 1 : 0;
      const item = { ...base, category, sub_category: t.getTypeOptions(category)[0] };
      const render = () => {
        index = 0;
        return Component({ item, onClose() {}, onSave: async () => {} });
      };
      render();
      if (kind === 'Upload') {
        states[0] = 'review';
        states[3] = 'test-image';
        states[formIndex] = { ...states[formIndex], ...item };
      }
      states[kind === 'Upload' ? 7 : 5] = ['Brown'];
      states[kind === 'Upload' ? 8 : 6] = false;
      const controls = nodes(render());
      assert.equal(
        controls.some((n) => n.type === fields.TopAttributeFields),
        false,
      );
      const order = controls
        .filter((n) =>
          ['Pattern', 'Fit', 'Heel height', 'Sleeve length', 'Item length'].includes(
            n.props.ariaLabel,
          ),
        )
        .map((n) => n.props.ariaLabel);
      const expectedOrder = [
        'Pattern',
        ...(t.categoryHasFit(category) ? ['Fit'] : []),
        ...(category === 'shoes' ? ['Heel height'] : []),
        ...(t.itemTypeHasSleeveLength(category, item.sub_category) ? ['Sleeve length'] : []),
        ...(t.getItemLengthOptions(category, item.sub_category).length ? ['Item length'] : []),
      ];
      assert.deepEqual(order, expectedOrder, `${kind}/${category} unchanged field order`);
      assert.equal(
        controls.some((n) =>
          React.Children.toArray(n.props.children).some(
            (child) => typeof child === 'string' && child.includes('AI suggested:'),
          ),
        ),
        true,
      );
    }
  }
  console.log(
    'PASS Tops field order, consistent responsive grid, hidden Tops AI color text, and unchanged non-Tops rendering.',
  );
  // Exercise both selection modes in the actual shared dropdown.
  global.document = { body: {} };
  const { SelectDropdown } = load('src/components/SelectDropdown.tsx', {
    react: hooks,
    'lucide-react': new Proxy({}, { get: () => noop }),
    'react-dom': { createPortal: (element) => element },
  });
  let selection = ['satin', 'lace'];
  const opts = ['ribbed', 'satin', 'lace', 'denim'].map((value) => ({ value, label: value }));
  const renderMulti = () => {
    index = 0;
    return SelectDropdown({
      values: selection,
      onValuesChange: (values) => {
        selection = values;
      },
      placeholder: 'Select Texture / Material',
      options: opts,
    });
  };
  states = [true, 0, { left: 0, top: 0, minWidth: 200 }];
  let dropdown = renderMulti();
  assert.equal(
    nodes(dropdown).find((n) => n.props.role === 'listbox').props['aria-multiselectable'],
    true,
  );
  assert.ok(nodes(dropdown).some((n) => n.type === 'span' && n.props.children === 'satin, lace'));
  const select = (value) => {
    dropdown = renderMulti();
    nodes(dropdown)
      .find(
        (n) =>
          n.props.role === 'option' &&
          n.props['data-option-index'] === opts.findIndex((o) => o.value === value),
      )
      .props.onClick();
  };
  select('denim');
  assert.deepEqual(selection, ['satin', 'lace', 'denim']);
  select('satin');
  assert.deepEqual(selection, ['lace', 'denim']);
  select('lace');
  select('denim');
  assert.deepEqual(selection, []);
  assert.ok(
    nodes(renderMulti()).some(
      (n) => n.type === 'span' && n.props.children === 'Select Texture / Material',
    ),
  );
  assert.equal(states[0], true); // Multiple selection keeps the menu available.
  nodes(renderMulti())
    .find((n) => n.type === 'button' && n.props['aria-haspopup'])
    .props.onKeyDown({ key: 'Escape', preventDefault() {} });
  assert.equal(states[0], false);
  states = [true, 0, { left: 0, top: 0, minWidth: 200 }];
  let single = '';
  index = 0;
  dropdown = SelectDropdown({
    value: 'satin',
    onChange: (value) => {
      single = value;
    },
    options: opts,
  });
  nodes(dropdown)
    .find((n) => n.props.role === 'option' && n.props['data-option-index'] === 0)
    .props.onClick();
  assert.equal(single, 'ribbed');
  assert.equal(states[0], false);
  console.log(
    'PASS texture dropdown multi-selection, existing selected values, clear/placeholder, single-select compatibility, and canonical color swatches in Add/Edit.',
  );
  console.log(
    'PASS all 8 Tops types, Upload/Edit visibility and saves, legacy normalization and raw-value preservation, AI normalization, and unchanged non-Tops taxonomy.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
