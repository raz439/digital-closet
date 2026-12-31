const ts = require('typescript');
const fs = require('fs');
const assert = require('node:assert/strict');
const React = require('react');
const path = require('path');
function load(file, dependencies = {}) {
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
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(
    (id) =>
      dependencies[id] ??
      (id.endsWith('.json')
        ? { __esModule: true, default: require(path.resolve(path.dirname(file), id)) }
        : id.startsWith('.')
          ? load(path.resolve(path.dirname(file), id + '.ts'), dependencies)
          : require(id)),
    module,
    module.exports,
  );
  return module.exports;
}
const vocabulary = load('src/lib/wardrobe.ts', {
  './topsTaxonomy': load('src/lib/topsTaxonomy.ts'),
  './bottomsTaxonomy': load('src/lib/bottomsTaxonomy.ts'),
  './dressesTaxonomy': load('src/lib/dressesTaxonomy.ts'),
  './shoesTaxonomy': load('src/lib/shoesTaxonomy.ts'),
  './bagsTaxonomy': load('src/lib/bagsTaxonomy.ts'),
  './jacketsTaxonomy': load('src/lib/jacketsTaxonomy.ts'),
  './knitwearTaxonomy': load('src/lib/knitwearTaxonomy.ts'),
});
const parser = load('src/lib/recommendationContextParser.ts', { './wardrobe': vocabulary });
const examples = [
  ['work', 'Work', 'professional'],
  ['university', 'University', 'study'],
  ['girls night', 'Girls Night', 'going-out'],
  ['picnic', 'Picnic', 'day-activity'],
  ['bar with friends', 'Bar With Friends', 'going-out'],
  ['birthday dinner', 'Birthday Dinner', 'celebration'],
  ['job interview', 'Job Interview', 'professional'],
  ['museum day', 'Museum Day', 'day-activity'],
  ['vacation dinner', 'Vacation Dinner', 'travel'],
  ['moonlit dragon gathering', 'Moonlit Dragon Gathering', null],
];
let state, cursor, effects, generated;
const anchor = { id: 'anchor', name: 'Top', category: 'tops', image_url: 'test', colors: [] };
const outfit = { top: anchor, shoes: { id: 'shoe' }, accessories: [], reasons: [] };
const hooks = {
  useState(initial) {
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
    return [
      state[index],
      (value) => {
        state[index] = typeof value === 'function' ? value(state[index]) : value;
      },
    ];
  },
  useMemo: (fn) => fn(),
  useEffect: (fn) => effects.push(fn),
};
const icon = () => null;
const modal = load('src/components/StyleWithAIModal.tsx', {
  '../lib/auth': { useWears: () => null },
  react: hooks,
  'lucide-react': Object.fromEntries(
    ['ArrowRight', 'Check', 'Loader2', 'Pencil', 'RefreshCw', 'Save', 'X'].map((key) => [
      key,
      icon,
    ]),
  ),
  '../lib/wardrobe': vocabulary,
  '../lib/anchoredOutfitRecommendations': {
    anchoredOutfitCombinationKey: () => 'anchor|shoe',
    generateAnchoredOutfits(items, mandatory, count, context, excluded) {
      generated = { mandatory, context, excluded };
      return [outfit];
    },
  },
  '../lib/weather': {},
  '../lib/weatherOutfitContext': {
    getWeatherOutfitContext: () => ({
      recommendationContext: { temperatureC: 24, weatherIntent: 'warm' },
    }),
  },
  '../lib/recommendationContextParser': parser,
  '../lib/lookImageRendering': { hasWhiteColor: () => false, LookImage: icon },
  './LookbookComposition': { LookbookComposition: icon },
  './OutfitRecommendations': {
    getItemsFromRecommendation: () => [anchor, outfit.shoes],
    getLookLabel: () => 'General',
    getRecommendationPieces: async () => [],
    layoutsFromPieces: () => ({}),
  },
});
function render() {
  cursor = 0;
  effects = [];
  return modal.StyleWithAIModal({
    anchorItem: anchor,
    allItems: [anchor, outfit.shoes],
    onClose() {},
    onSaveLook() {},
    onEditLook() {},
  });
}
function nodes(root) {
  if (!React.isValidElement(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(nodes)];
}
for (const [raw, title, signal] of examples) {
  for (const method of ['Enter', 'arrow']) {
    state = [
      { location: { name: 'Fresh' }, temperature: 24, condition: 'Clear' },
      raw,
      '',
      [outfit],
    ];
    let tree = render();
    const form = nodes(tree).find((n) => n.type === 'form');
    const input = nodes(form).find((n) => n.type === 'input');
    const button = nodes(form).find((n) => n.type === 'button');
    assert.equal(
      input.props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: false } }),
      undefined,
    );
    assert.equal(button.props.type, 'submit');
    assert.equal(form.props.autoComplete, 'off');
    assert.equal(input.props.autoComplete, 'off');
    assert.equal(input.props.list, undefined);
    assert.equal(
      nodes(form).some((n) => n.type === 'datalist' || n.props.role === 'listbox'),
      false,
    );
    assert.equal(button.props.onClick, undefined); // Both native actions submit the same form.
    let prevented = false;
    form.props.onSubmit({
      preventDefault() {
        prevented = true;
      },
    });
    assert.ok(prevented);
    assert.equal(state[2], raw);
    assert.equal(state[1], raw);
    tree = render();
    effects.at(-1)();
    tree = render();
    assert.equal(generated.context.rawOccasion, raw);
    assert.equal(generated.context.temperatureC, 24);
    assert.equal(generated.mandatory.id, anchor.id);
    if (signal) assert.ok(generated.context.occasionSignals.includes(signal));
    else {
      assert.equal(generated.context.occasion, undefined);
      assert.deepEqual(generated.context.occasionSignals, []);
    }
    const card = nodes(tree).find((n) => typeof n.type === 'function' && n.props.outfit);
    assert.equal(card.props.occasionTitle, title);
    const refresh = nodes(tree).find(
      (n) =>
        n.type === 'button' &&
        React.Children.toArray(n.props.children).some(
          (child) => typeof child === 'string' && child.includes('Refresh Ideas'),
        ),
    );
    refresh.props.onClick();
    assert.equal(generated.context.rawOccasion, raw);
    assert.ok(generated.excluded.has('anchor|shoe'));
  }
  console.log(
    'PASS Enter/arrow form wiring, title, signals, raw text, anchor/weather, refresh:',
    raw,
  );
}
assert.ok(
  parser
    .parseOccasionRecommendationContext('birthday dinner at a bar')
    .occasionSignals.includes('going-out'),
);
(async () => {
  let stored = JSON.stringify({ source: 'current', name: 'Fallback', latitude: 1, longitude: 2 });
  let permission = 'granted',
    accuracy = 30,
    fail = false,
    requests = 0;
  global.localStorage = { getItem: () => stored, setItem: (_, value) => (stored = value) };
  global.window = { setTimeout, clearTimeout, dispatchEvent() {} };
  global.CustomEvent = class {};
  Object.defineProperty(global, 'navigator', {
    configurable: true,
    value: {
      permissions: { query: async () => ({ state: permission }) },
      geolocation: {
        getCurrentPosition(success, failure, options) {
          requests++;
          assert.deepEqual(options, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
          fail
            ? failure(new Error('timeout'))
            : success({ coords: { latitude: 3, longitude: 4, accuracy } });
        },
      },
    },
  });
  global.fetch = async (url) => {
    assert.ok(url.includes('latitude=3'));
    assert.ok(url.includes('longitude=4'));
    return { ok: true, json: async () => ({ city: 'Fresh' }) };
  };
  const weather = load('src/lib/weather.ts');
  const manual = { source: 'manual', name: 'Chosen city', latitude: 10, longitude: 20 };
  stored = JSON.stringify(manual);
  assert.deepEqual(await weather.refreshWeatherLocation(), manual);
  assert.equal(requests, 0);
  assert.deepEqual(
    await weather.refreshWeatherLocation(undefined, { requestPermission: true }),
    manual,
  );
  assert.equal(requests, 0);
  stored = JSON.stringify({ source: 'current', name: 'Fallback', latitude: 1, longitude: 2 });
  assert.equal((await weather.refreshWeatherLocation()).name, 'Fresh');
  assert.equal(JSON.parse(stored).accuracyMeters, 30);
  for (const value of ['prompt', 'denied']) {
    permission = value;
    const before = requests;
    assert.equal((await weather.refreshWeatherLocation()).name, 'Fresh');
    assert.equal(requests, before);
  }
  permission = 'prompt';
  let before = requests;
  await weather.refreshWeatherLocation(undefined, { requestPermission: true });
  assert.equal(requests, before + 1);
  const permissions = navigator.permissions;
  delete navigator.permissions;
  before = requests;
  await weather.refreshWeatherLocation(undefined, { requestPermission: true });
  assert.equal(requests, before + 1);
  navigator.permissions = permissions;
  permission = 'granted';
  accuracy = 20000;
  assert.equal((await weather.refreshWeatherLocation()).accuracyMeters, 30);
  accuracy = 30;
  fail = true;
  assert.equal((await weather.refreshWeatherLocation()).name, 'Fresh');
  fail = false;
  const normalFetch = global.fetch;
  global.fetch = async (url) => {
    stored = JSON.stringify(manual);
    return normalFetch(url);
  };
  assert.deepEqual(await weather.refreshWeatherLocation(), manual);
  assert.deepEqual(JSON.parse(stored), manual);
  global.fetch = normalFetch;
  stored = JSON.stringify({ name: 'Legacy city', latitude: 1, longitude: 2 });
  assert.equal(weather.loadWeatherLocation().source, 'manual');
  stored = JSON.stringify({ name: 'Current location', latitude: 1, longitude: 2 });
  assert.equal(weather.loadWeatherLocation().source, 'current');
  console.log('PASS manual source priority, pending refresh race, legacy source handling');
  console.log(
    'PASS fresh high-accuracy geolocation, persistence, permission safety, poor-accuracy rejection, timeout fallback',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
