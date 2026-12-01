import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { resolveConfig } from '../src/config.mjs';
import { createSettingsController, RESET_ALIASES, RESET_FIELDS, SETTINGS_FIELDS, validateSetting } from '../client/controller.mjs';
import { createClientPlugin } from '../client/index.mjs';
import { EN, ZH } from '../client/view.mjs';

const defaults = () => ({ ...resolveConfig(), allowBrandColors: false, brandIntent: '' });
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(initial = { status: 'ready', writable: true, value: defaults() }) {
  let snapshot = { revision: 0, ...initial };
  const listeners = new Set();
  const writes = [];
  const form = {
    getSnapshot: () => snapshot,
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    publish(next) { snapshot = { ...snapshot, ...next }; for (const fn of [...listeners]) fn(); },
    async set(field, value) {
      writes.push({ field, value });
      form.publish({ value: { ...snapshot.value, [field]: value }, revision: snapshot.revision + 1 });
      return true;
    },
    async mutate(ops) {
      writes.push({ ops });
      form.publish({ value: defaults(), revision: snapshot.revision + 1 });
      return true;
    },
  };
  return { form, writes, listeners };
}

test('controller shows loading and read-only state without making persistence writes', async () => {
  const f = fixture({ status: 'loading', writable: false, value: undefined });
  const controller = createSettingsController(f.form);
  const changes = [];
  const off = controller.store.subscribe(() => { changes.push(controller.store.getSnapshot()); });
  assert.equal(controller.store.getSnapshot().status, 'loading');
  assert.equal(await controller.set('enhancedThinking', false), false);
  f.form.publish({ status: 'ready', writable: false, value: defaults() });
  assert.equal(controller.store.getSnapshot().value.enhancedThinking, true);
  assert.equal(await controller.reset(), false);
  assert.deepEqual(f.writes, []);
  assert.equal(changes.length, 1);
  off();
  controller.dispose();
  assert.equal(f.listeners.size, 0);
});

test('saving enhancedThinking adopts only the Host-accepted value and exposes pending state', async () => {
  const f = fixture();
  let settle;
  f.form.set = (field, value) => new Promise(resolve => { settle = () => {
    f.form.publish({ value: { ...f.form.getSnapshot().value, [field]: value } });
    resolve(true);
  }; });
  const controller = createSettingsController(f.form);
  const saved = controller.set('enhancedThinking', false);
  assert.equal(controller.store.getSnapshot().saving, true);
  assert.equal(controller.store.getSnapshot().value.enhancedThinking, true);
  settle();
  assert.equal(await saved, true);
  assert.equal(controller.store.getSnapshot().saving, false);
  assert.equal(controller.store.getSnapshot().value.enhancedThinking, false);
  assert.equal(controller.store.getSnapshot().notice, 'saved');
  controller.dispose();
});

test('host refusal/reconnect updates and transport errors preserve accepted settings', async () => {
  const f = fixture();
  const controller = createSettingsController(f.form);
  f.form.set = async () => false;
  assert.equal(await controller.set('thinkingLevel', 'deep'), false);
  assert.equal(controller.store.getSnapshot().value.thinkingLevel, 'balanced');
  assert.equal(controller.store.getSnapshot().error, 'refused');
  f.form.publish({ value: { ...defaults(), thinkingLevel: 'deep', enhancedThinking: false } });
  assert.equal(controller.store.getSnapshot().value.thinkingLevel, 'deep');
  f.form.set = async () => { throw new Error('network down'); };
  assert.equal(await controller.set('enhancedThinking', true), false);
  assert.equal(controller.store.getSnapshot().error, 'failed');
  assert.equal(controller.store.getSnapshot().value.enhancedThinking, false);
  controller.dispose();
});

test('invalid UI values never reach the Host and reset clears overrides atomically', async () => {
  const f = fixture();
  const controller = createSettingsController(f.form);
  for (const [field, value] of [['thinkingLevel', 'extreme'], ['enhancedThinking', 'false'], ['claudeMode', 'true'], ['expandMode', 'true'], ['planMode', 1], ['reviewMode', 0], ['exploreMode', 'false'], ['shellTool', 'true'], ['shellBackend', 'fish'], ['shellPath', 'x'.repeat(1001)], ['wslDistro', 'x'.repeat(101)], ['brandIntent', 'x'.repeat(201)], ['maxSkillLoads', 3], ['maxFiles', 1.5]]) {
    assert.equal(await controller.set(field, value), false);
  }
  assert.equal(f.writes.length, 0);
  assert.equal(await controller.reset(), true);
  assert.deepEqual(f.writes[0], { ops: [...RESET_FIELDS.map(field => ({ op: 'unset', path: [field] })), ...RESET_ALIASES.map(field => ({ op: 'unset', path: [field] }))] });
  assert.equal(f.writes[0].ops.some(operation => operation.path[0] === 'knowledgeConfig'), false, 'project cards and knowledge sources are user content, not inherited defaults');
  assert.equal(f.writes[0].ops.some(operation => operation.path[0] === 'bashTool'), true, 'legacy profiles must not revive the shell from bashTool after a reset');
  controller.dispose();
});

test('older Host profiles show extension modes off without writing defaults and mode reset clears overrides', async () => {
  const previous = { ...defaults() };
  const fields = ['claudeMode', 'expandMode', 'planMode', 'reviewMode', 'exploreMode'];
  for (const field of fields) delete previous[field];
  const f = fixture({ status: 'ready', writable: true, value: previous });
  const controller = createSettingsController(f.form);
  for (const field of fields) assert.equal(controller.store.getSnapshot().value[field], false, field);
  assert.deepEqual(f.writes, []);
  for (const field of fields) {
    assert.equal(await controller.set(field, true), true);
    assert.equal(controller.store.getSnapshot().value[field], true);
  }
  f.form.set = async () => false;
  assert.equal(await controller.set('planMode', false), false);
  assert.equal(controller.store.getSnapshot().value.planMode, true);
  assert.equal(await controller.reset(), true);
  for (const field of fields) assert.equal(controller.store.getSnapshot().value[field], false, field);
  const resets = f.writes.at(-1).ops.map(operation => operation.path[0]);
  for (const field of fields) assert.ok(resets.includes(field), field);
  controller.dispose();
});

test('optional numeric overrides display the same profile defaults as the runtime', async () => {
  const raw = { ...defaults() };
  for (const field of ['maxOutputChars', 'maxFiles', 'maxFileBytes', 'maxSkillLoads']) delete raw[field];
  const f = fixture({ status: 'ready', writable: true, value: raw });
  const controller = createSettingsController(f.form);
  for (const profile of ['lean', 'balanced', 'thorough']) {
    f.form.publish({ value: { ...raw, profile } });
    const display = controller.store.getSnapshot().value;
    const runtime = resolveConfig({ profile });
    for (const field of ['maxOutputChars', 'maxFiles', 'maxFileBytes', 'maxSkillLoads']) assert.equal(display[field], runtime[field]);
  }
  f.form.publish({ value: { ...raw, profile: 'lean', maxFiles: 45 } });
  assert.equal(controller.store.getSnapshot().value.maxFiles, 45);
  assert.equal(f.writes.length, 0);
  controller.dispose();
});

test('disposing a surface unsubscribes immediately and suppresses in-flight UI notifications', async () => {
  const f = fixture();
  let finish;
  f.form.set = () => new Promise(resolve => { finish = resolve; });
  const controller = createSettingsController(f.form);
  let notifications = 0;
  controller.store.subscribe(() => { notifications += 1; });
  const write = controller.set('toolSet', 'compact');
  assert.equal(notifications, 1);
  controller.dispose();
  controller.dispose();
  assert.equal(f.listeners.size, 0);
  finish(true);
  await write;
  f.form.publish({ value: { ...defaults(), toolSet: 'compact' } });
  assert.equal(notifications, 1);
  assert.equal(await controller.set('enhancedThinking', false), false);
});

const h = (type, props, ...children) => typeof type === 'function' ? type(props ?? {}) : ({ type, props: props ?? {}, children: children.flat().filter(child => child !== null && child !== undefined) });
function descendants(tree) {
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...tree.children.flatMap(descendants)];
}
function control(tree, suffix) {
  return descendants(tree).find(node => node.props.id?.endsWith(`-${suffix}`));
}
function content(tree) {
  if (typeof tree === 'string') return tree;
  return tree?.children?.map(content).join(' ') ?? '';
}

function pluginFixture(form, plugin = createClientPlugin({ createElement: h })) {
  const effects = [];
  const registrations = new Map();
  const ctx = {
    effect(start) { const dispose = start(); if (typeof dispose === 'function') effects.push(dispose); },
    locale: {
      register(namespace, dictionaries) {
        assert.equal(namespace, 'settings.strongSkills');
        assert.equal(dictionaries.zh.enhanced, '增强思考');
        return () => {};
      },
      bind: () => key => EN[key] ?? key,
    },
    configForms: {
      get(entryId) { assert.equal(entryId, 'strong-skills'); return form; },
    },
    slots: {
      inject(_slot, register) { return register(); },
      register(options, component) {
        registrations.set(options.name, { options, component });
        return () => { registrations.delete(options.name); };
      },
    },
  };
  plugin.apply(ctx);
  return {
    registrations,
    render(name = 'settings.section', dictionary = EN) {
      const { options, component } = registrations.get(name);
      const face = options.inject();
      return component({ ...face, useStrongSettings: selector => selector(face.hooks.strongSettings.getSnapshot()), t: key => dictionary[key] ?? key });
    },
    dispose() { for (const dispose of effects.reverse()) dispose(); },
  };
}

test('actual plugin keeps dedicated Settings and bundle slots visible through Host namespace availability changes', async () => {
  const f = fixture({ status: 'unavailable', writable: false, value: undefined });
  const ui = pluginFixture(f.form);
  const settings = ui.registrations.get('settings.section');
  const bundle = ui.registrations.get('plugins.bundle.config');
  assert.equal(ui.registrations.size, 2);
  assert.equal(f.listeners.size, 1);
  const face = settings.options.inject();
  let notices = 0;
  face.hooks.strongSettings.subscribe(() => { notices += 1; });
  for (const surface of ['settings.section', 'plugins.bundle.config']) {
    const tree = ui.render(surface);
    assert.ok(content(tree).includes(EN.unavailable));
    for (const key of ['availabilityHint', 'availabilityProfile', 'availabilityVersion', 'availabilityLogs']) {
      assert.ok(content(tree).includes(EN[key]), `missing ${key}`);
    }
    assert.equal(control(tree, 'enhancedThinking'), undefined);
  }
  assert.equal(await face.set('enhancedThinking', false), false);
  assert.equal(await face.reset(), false);
  assert.deepEqual(f.writes, []);

  f.form.publish({ status: 'loading' });
  assert.ok(content(ui.render()).includes(EN.loading));
  assert.equal(await face.set('enhancedThinking', false), false);
  f.form.publish({ status: 'ready', writable: true, value: defaults() });
  assert.equal(ui.registrations.get('settings.section'), settings);
  assert.equal(ui.registrations.get('plugins.bundle.config'), bundle);
  assert.equal(control(ui.render(), 'enhancedThinking').props.disabled, false);
  assert.equal(await face.set('enhancedThinking', false), true);
  assert.equal(control(ui.render(), 'enhancedThinking').props.checked, false);
  assert.deepEqual(f.writes, [{ field: 'enhancedThinking', value: false }]);

  // ConfigForms can retain an accepted value when its namespace disappears.
  f.form.publish({ status: 'unavailable', writable: false });
  assert.equal(ui.registrations.size, 2);
  assert.ok(content(ui.render()).includes(EN.unavailable));
  assert.equal(control(ui.render(), 'enhancedThinking'), undefined);
  assert.equal(face.hooks.strongSettings.getSnapshot().writable, false);
  assert.equal(await face.set('enhancedThinking', true), false);
  assert.equal(await face.reset(), false);
  assert.equal(f.writes.length, 1);
  assert.equal(f.listeners.size, 1);
  ui.dispose();
  assert.equal(ui.registrations.size, 0);
  assert.equal(f.listeners.size, 0);
  const before = notices;
  f.form.publish({ status: 'ready', writable: true, value: defaults() });
  assert.equal(notices, before);
});

test('actual plugin registers dedicated Settings and bundle slots without waiting for the Host namespace', () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  const settings = ui.registrations.get('settings.section');
  const bundle = ui.registrations.get('plugins.bundle.config');
  assert.equal(settings.options.id, 'strong-skills');
  assert.equal(settings.options.label(), 'Strong Skills');
  assert.equal(bundle.options.key, 'dsh-strong-skills');
  assert.notEqual(settings.options.inject().surfaceId, bundle.options.inject().surfaceId);
  const tree = ui.render();
  for (const field of SETTINGS_FIELDS) assert.ok(control(tree, field), `missing control for ${field}`);
  ui.dispose();
  assert.equal(ui.registrations.size, 0);
  assert.equal(f.listeners.size, 0);
});

test('enhanced thinking and model controls persist through the injected Host form, with dependent controls disabled', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  let tree = ui.render();
  control(tree, 'enhancedThinking').props.onChange({ currentTarget: { checked: false } });
  await tick();
  tree = ui.render();
  assert.deepEqual(f.writes[0], { field: 'enhancedThinking', value: false });
  assert.equal(control(tree, 'enhancedThinking').props.checked, false);
  assert.equal(control(tree, 'thinkingLevel').props.disabled, true);
  assert.equal(control(tree, 'clarification').props.disabled, true);
  const select = control(tree, 'modelPreset');
  assert.equal(select.props.disabled, false);
  assert.deepEqual(select.children.map(node => node.props.value), ['auto', 'deepseek-v4-pro', 'deepseek-v4.1-flash-1017', 'generic']);
  select.props.onChange({ currentTarget: { value: 'deepseek-v4.1-flash-1017' } });
  await tick();
  assert.equal(f.form.getSnapshot().value.modelPreset, 'deepseek-v4.1-flash-1017');
  ui.dispose();
  // A fresh page reads the persisted Host state, with no browser storage involved.
  const reopened = pluginFixture(f.form);
  assert.equal(control(reopened.render(), 'enhancedThinking').props.checked, false);
  reopened.dispose();
});

test('number and text blur edits restore saved values on refusal and read-only form disables every control', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  f.form.set = async () => false;
  const number = { value: '100', checkValidity: () => true, reportValidity() {} };
  control(ui.render(), 'maxFiles').props.onBlur({ currentTarget: number });
  const text = { value: 'unsaved brand' };
  control(ui.render(), 'brandIntent').props.onBlur({ currentTarget: text });
  await tick();
  assert.equal(number.value, '800');
  assert.equal(text.value, '');
  f.form.publish({ writable: false });
  for (const node of descendants(ui.render()).filter(node => ['select', 'input', 'textarea', 'button'].includes(node.type))) {
    assert.equal(node.props.disabled, true);
  }
  ui.dispose();
});

test('both native surfaces expose bilingual mode switches, persist choices, and explain enhanced-off behavior', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  const fields = ['claudeMode', 'expandMode', 'planMode', 'reviewMode', 'exploreMode'];
  const dependent = new Set(['planMode', 'reviewMode', 'exploreMode']);
  for (const dictionary of [EN, ZH]) {
    for (const surface of ['settings.section', 'plugins.bundle.config']) {
      const tree = ui.render(surface, dictionary);
      assert.ok(content(tree).includes(dictionary.modes));
      for (const field of fields) {
        const input = control(tree, field);
        const nodes = descendants(tree);
        const label = nodes.find(node => node.type === 'label' && node.props.htmlFor === input.props.id);
        const hint = nodes.find(node => node.props.id === input.props['aria-describedby']);
        assert.equal(content(label), dictionary[field]);
        assert.equal(content(hint), dictionary[`${field}Hint`]);
        assert.equal(input.props.role, 'switch');
        assert.equal(input.props.checked, false);
        assert.equal(input.props.disabled, dependent.has(field), field);
      }
      assert.ok(content(tree).includes(dictionary.expandNote));
    }
  }
  control(ui.render(), 'expandMode').props.onChange({ currentTarget: { checked: true } });
  await tick();
  for (const field of dependent) assert.equal(control(ui.render(), field).props.disabled, false, field);
  for (const field of fields) {
    control(ui.render(), field).props.onChange({ currentTarget: { checked: true } });
    await tick();
    assert.equal(f.form.getSnapshot().value[field], true);
  }
  control(ui.render(), 'enhancedThinking').props.onChange({ currentTarget: { checked: false } });
  await tick();
  for (const dictionary of [EN, ZH]) {
    const tree = ui.render('settings.section', dictionary);
    assert.ok(content(tree).includes(dictionary.modesThinkingOff));
    assert.equal(content(tree).includes(dictionary.expandNote), false);
    for (const field of fields) {
      assert.equal(control(tree, field).props.checked, true);
      assert.equal(control(tree, field).props.disabled, false, 'preferences remain editable while planning is paused');
    }
  }
  ui.dispose();
  const reopened = pluginFixture(f.form);
  for (const field of fields) assert.equal(control(reopened.render(), field).props.checked, true, field);
  reopened.dispose();
});

test('optional shell starts off, explains native-tool separation, and enables dependent controls only after consent', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  let tree = ui.render();
  assert.equal(control(tree, 'shellTool').props.checked, false);
  assert.equal(control(tree, 'shellTool').props.disabled, false);
  for (const field of ['shellBackend', 'shellPath', 'wslDistro']) assert.equal(control(tree, field).props.disabled, true, field);
  assert.ok(content(tree).includes(EN.shellHint));
  assert.equal(content(tree).includes(EN.shellOn), false);
  control(tree, 'shellTool').props.onChange({ currentTarget: { checked: true } });
  await tick();
  assert.deepEqual(f.writes[0], { field: 'shellTool', value: true });
  tree = ui.render();
  for (const field of ['shellBackend', 'shellPath', 'wslDistro']) assert.equal(control(tree, field).props.disabled, false, field);
  assert.ok(content(tree).includes(EN.shellOn));
  const backend = control(tree, 'shellBackend');
  assert.deepEqual(backend.children.map(node => node.props.value), ['auto', 'git-bash', 'wsl', 'bash', 'pwsh', 'cmd', 'builtin']);
  assert.equal(backend.children.find(node => node.props.value === 'bash').children[0], EN.shellBash);
  assert.equal(backend.children.find(node => node.props.value === 'builtin').children[0], EN.shellBuiltin);
  assert.equal(control(tree, 'webTool').props.checked, true);
  assert.equal(control(tree, 'browseTool').props.value, 'auto');
  assert.deepEqual(control(tree, 'browseTool').children.map(node => node.props.value), ['auto', 'on', 'off']);
  assert.equal(control(tree, 'ptcMode').props.value, 'auto');
  assert.deepEqual(control(tree, 'ptcMode').children.map(node => node.props.value), ['auto', 'on', 'off']);
  assert.equal(control(tree, 'browserPath').props.defaultValue, '');
  backend.props.onChange({ currentTarget: { value: 'git-bash' } });
  await tick();
  assert.deepEqual(f.writes[1], { field: 'shellBackend', value: 'git-bash' });
  control(ui.render(), 'shellPath').props.onBlur({ currentTarget: { value: 'C:/Program Files/Git/bin/bash.exe' } });
  await tick();
  assert.deepEqual(f.writes[2], { field: 'shellPath', value: 'C:/Program Files/Git/bin/bash.exe' });
  control(ui.render(), 'wslDistro').props.onBlur({ currentTarget: { value: 'Ubuntu' } });
  await tick();
  assert.deepEqual(f.writes[3], { field: 'wslDistro', value: 'Ubuntu' });
  control(ui.render(), 'shellTool').props.onChange({ currentTarget: { checked: false } });
  await tick();
  tree = ui.render();
  assert.equal(content(tree).includes(EN.shellOn), false);
  for (const field of ['shellBackend', 'shellPath', 'wslDistro']) assert.equal(control(tree, field).props.disabled, true, field);
  ui.dispose();
});

test('desktop control starts off, is expanded-only, and warns before granting live desktop access', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  let tree = ui.render();
  assert.equal(control(tree, 'desktopTool').props.checked, false);
  assert.equal(control(tree, 'desktopTool').props.disabled, false);
  assert.ok(content(tree).includes(EN.desktopToolHint));
  assert.equal(content(tree).includes(EN.desktopOn), false);
  assert.throws(() => validateSetting('desktopTool', 'true'), /must be boolean/);
  control(tree, 'desktopTool').props.onChange({ currentTarget: { checked: true } });
  await tick();
  assert.deepEqual(f.writes[0], { field: 'desktopTool', value: true });
  tree = ui.render();
  assert.equal(control(tree, 'desktopTool').props.checked, true);
  assert.ok(content(tree).includes(EN.desktopOn));
  control(tree, 'toolSet').props.onChange({ currentTarget: { value: 'compact' } });
  await tick();
  tree = ui.render();
  assert.equal(control(tree, 'desktopTool').props.disabled, true);
  assert.equal(content(tree).includes(EN.desktopOn), false);
  assert.ok(content(tree).includes(EN.desktopCompact));
  ui.dispose();
});

test('older Host profiles migrate legacy bashTool to the shell display default without writing', () => {
  const previous = { ...defaults(), bashTool: true };
  delete previous.shellTool;
  const f = fixture({ status: 'ready', writable: true, value: previous });
  const controller = createSettingsController(f.form);
  assert.equal(controller.store.getSnapshot().value.shellTool, true);
  assert.equal(controller.store.getSnapshot().value.shellBackend, 'auto');
  assert.equal(controller.store.getSnapshot().value.shellPath, '');
  assert.equal(controller.store.getSnapshot().value.wslDistro, '');
  assert.deepEqual(f.writes, []);
  controller.dispose();
});

test('English and Chinese copy have the same keys', () => {
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(ZH).sort());
  assert.equal(ZH.title, 'Strong Skills 编程增强');
});

test('knowledge forms save projects and scoped sources through the Host, edit scopes atomically and protect read-only profiles', async () => {
  const f = fixture(), ui = pluginFixture(f.form);
  const forms = tree => descendants(tree).filter(node => node.type === 'form');
  const submit = async (form, values) => { form.props.onSubmit({ preventDefault() {}, currentTarget: { elements: { namedItem: name => ({ value: values[name] ?? '' }) } } }); await tick(); };
  let tree = ui.render();
  await submit(forms(tree).find(form => descendants(form).some(node => node.props.name === 'root')), { root: '/work/project-a', name: 'Project A', notes: 'Use Node.js; npm test' });
  let stored = JSON.parse(f.form.getSnapshot().value.knowledgeConfig);
  assert.equal(stored.projects[0].notes, 'Use Node.js; npm test');
  tree = ui.render();
  const importForm = forms(tree).find(form => descendants(form).some(node => node.props.name === 'location'));
  const scopeSelect = descendants(importForm).find(node => node.props.name === 'scope');
  assert.ok(scopeSelect.children.some(option => option.props.value === '/work/project-a'));
  await submit(importForm, { id: 'docs', name: 'Docs', kind: 'github', location: 'https://github.com/example/docs', scope: '/work/project-a', ref: 'main' });
  stored = JSON.parse(f.form.getSnapshot().value.knowledgeConfig);
  assert.equal(stored.libraries[0].scope, '/work/project-a');
  tree = ui.render('plugins.bundle.config');
  await submit(forms(tree).find(form => descendants(form).some(node => node.props.name === 'root' && node.props.defaultValue === '/work/project-a')), { root: '/work/new-root', name: 'Project A', notes: 'Updated card' });
  stored = JSON.parse(f.form.getSnapshot().value.knowledgeConfig);
  assert.equal(stored.libraries[0].scope, '/work/new-root');
  assert.equal(stored.projects[0].notes, 'Updated card');
  const writes = f.writes.length;
  assert.equal(await ui.registrations.get('settings.section').options.inject().set('knowledgeConfig', '{invalid'), false);
  assert.equal(f.writes.length, writes);
  f.form.publish({ writable: false });
  tree = ui.render();
  for (const form of forms(tree)) for (const control of descendants(form).filter(node => ['input', 'select', 'textarea', 'button'].includes(node.type))) assert.equal(control.props.disabled, true);
  f.form.publish({ writable: true });
  tree = ui.render();
  descendants(tree).find(node => node.type === 'button' && content(node) === EN.projectDelete).props.onClick();
  await tick();
  stored = JSON.parse(f.form.getSnapshot().value.knowledgeConfig);
  assert.deepEqual(stored, { projects: [], libraries: [] });
  assert.ok(f.writes.every(write => write.field === 'knowledgeConfig'));
  ui.dispose();
});

test('packaged bundle is fresh, registers lazily, and runs the same client surfaces', async () => {
  execFileSync(process.execPath, ['scripts/build-ui.mjs', '--check'], { cwd: new URL('../', import.meta.url), stdio: 'pipe' });
  const source = await readFile(new URL('../client/client.js', import.meta.url), 'utf8');
  let entry;
  const requested = [];
  runInNewContext(source, { window: { __ModuleLoader__: { load(record) { entry = record; } } } });
  assert.equal(entry.id, 'dsh-strong-skills');
  assert.equal(requested.length, 0);
  const plugin = entry.factory(name => { requested.push(name); assert.equal(name, 'react'); return { createElement: h }; });
  assert.deepEqual(requested, ['react']);
  const f = fixture({ status: 'unavailable', writable: false, value: undefined });
  const ui = pluginFixture(f.form, plugin);
  assert.equal(ui.registrations.size, 2);
  assert.ok(content(ui.render()).includes(EN.unavailable));
  f.form.publish({ status: 'ready', writable: true, value: defaults() });
  assert.ok(control(ui.render('plugins.bundle.config'), 'enhancedThinking'));
  const fields = ['claudeMode', 'expandMode', 'planMode', 'reviewMode', 'exploreMode'];
  control(ui.render('plugins.bundle.config'), 'expandMode').props.onChange({ currentTarget: { checked: true } });
  await tick();
  for (const field of fields) {
    control(ui.render('plugins.bundle.config'), field).props.onChange({ currentTarget: { checked: true } });
    await tick();
    assert.equal(control(ui.render(), field).props.checked, true, field);
  }
  ui.dispose();
  assert.equal(f.listeners.size, 0);
});
test('a corrupted knowledgeConfig degrades to a read-only notice instead of breaking the section', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  const raw = '{"projects":[{"root":"/work/a"}';
  f.form.publish({ value: { ...f.form.getSnapshot().value, knowledgeConfig: raw } });
  let tree = ui.render();
  assert.ok(content(tree).includes(EN.knowledgeDamaged));
  assert.ok(content(tree).includes(EN.knowledgeRestoreMissing));
  const textarea = descendants(tree).find(node => node.type === 'textarea' && node.props.readOnly === true);
  assert.equal(textarea.props.defaultValue, raw);
  assert.equal(descendants(tree).find(node => node.type === 'button' && content(node) === EN.knowledgeRestore).props.disabled, true);
  // The rest of the form still renders and the reason stays readable.
  assert.ok(control(tree, 'enhancedThinking'));
  const error = ui.registrations.get('settings.section').options.inject().hooks.strongSettings.getSnapshot().error;
  assert.ok(error.length > 0);

  // Recovering needs an earlier decodable value, which a successful render records.
  const value = JSON.stringify({ projects: [{ root: '/work/a', name: 'A', notes: '' }], libraries: [] });
  assert.equal(await ui.registrations.get('settings.section').options.inject().set('knowledgeConfig', value), true);
  tree = ui.render();
  assert.equal(content(tree).includes(EN.knowledgeDamaged), false);
  f.form.publish({ value: { ...f.form.getSnapshot().value, knowledgeConfig: '{oops' } });
  assert.equal(content(ui.render()).includes(EN.knowledgeDamaged), true);
  const restore = descendants(ui.render()).find(node => node.type === 'button' && content(node) === EN.knowledgeRestore);
  assert.equal(restore.props.disabled, false);
  restore.props.onClick();
  await tick();
  await tick();
  assert.equal(JSON.parse(f.form.getSnapshot().value.knowledgeConfig).projects[0].root, '/work/a');
  assert.equal(content(ui.render()).includes(EN.knowledgeDamaged), false);
  ui.dispose();
});

test('resetting inherited settings keeps project cards and knowledge sources', async () => {
  const f = fixture();
  const controller = createSettingsController(f.form);
  const value = JSON.stringify({ projects: [{ root: '/work/a', name: 'A', notes: '' }], libraries: [] });
  assert.equal(await controller.update('knowledgeConfig', () => value), true);
  assert.equal(await controller.reset(), true);
  const fields = f.writes.at(-1).ops.map(operation => operation.path[0]);
  assert.equal(fields.includes('knowledgeConfig'), false);
  assert.ok(fields.includes('enhancedThinking'));
  controller.dispose();
});

test('concurrent knowledge saves merge against the Host value instead of a render snapshot', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  const forms = () => descendants(ui.render()).filter(node => node.type === 'form');
  const submit = (form, values) => form.props.onSubmit({
    preventDefault() {},
    currentTarget: { elements: { namedItem: name => ({ value: values[name] ?? '' }) } },
  });
  const add = forms().find(form => descendants(form).some(node => node.props.name === 'root'));
  // Both clicks land before either save settles: the second must merge into the first.
  submit(add, { root: '/work/one', name: 'One' });
  submit(add, { root: '/work/two', name: 'Two' });
  for (let index = 0; index < 6; index += 1) await tick();
  assert.deepEqual(JSON.parse(f.form.getSnapshot().value.knowledgeConfig).projects.map(project => project.root), ['/work/one', '/work/two']);
  ui.dispose();
});

test('a refused knowledge save explains itself inside the edited form', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  const value = JSON.stringify({ projects: [], libraries: [{ id: 'docs', name: 'Docs', kind: 'local', location: '/work/docs', scope: 'global', ref: '' }] });
  assert.equal(await ui.registrations.get('settings.section').options.inject().set('knowledgeConfig', value), true);
  const form = descendants(ui.render()).filter(node => node.type === 'form').find(node => descendants(node).some(child => child.props.name === 'id' && child.props.defaultValue === ''));
  form.props.onSubmit({
    preventDefault() {},
    currentTarget: { elements: { namedItem: name => ({ value: { id: 'docs', name: 'Second', kind: 'local', location: '/work/second', scope: 'global' }[name] ?? '' }) } },
  });
  await tick();
  await tick();
  assert.ok(content(ui.render()).includes('Library IDs must be unique'));
  assert.equal(f.writes.length, 1);
  ui.dispose();
});

test('a save in flight marks the section busy without disabling the controls being edited', async () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  let release;
  f.form.set = (field, value) => new Promise(resolve => {
    release = () => { f.form.publish({ value: { ...f.form.getSnapshot().value, [field]: value } }); resolve(true); };
  });
  const idle = ui.render();
  const editable = new Set(descendants(idle).filter(node => ['input', 'select', 'textarea'].includes(node.type) && node.props.disabled !== true).map(node => node.props.id));
  control(idle, 'brandIntent').props.onBlur({ currentTarget: { value: 'warm neutrals' } });
  await tick();
  const busy = ui.render();
  assert.equal(descendants(busy).find(node => node.type === 'section').props['aria-busy'], 'true');
  for (const node of descendants(busy).filter(node => editable.has(node.props.id))) assert.notEqual(node.props.disabled, true, node.props.id);
  release();
  await tick();
  assert.equal(descendants(ui.render()).find(node => node.type === 'section').props['aria-busy'], 'false');
  ui.dispose();
});

test('hints are siblings of labels and every aria-describedby reference resolves', () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  const tree = ui.render();
  const nodes = descendants(tree);
  const ids = new Set(nodes.map(node => node.props.id).filter(Boolean));
  for (const node of nodes) {
    const described = node.props['aria-describedby'];
    if (!described) continue;
    for (const reference of String(described).split(' ')) assert.ok(ids.has(reference), 'dangling ' + reference);
  }
  for (const label of nodes.filter(node => node.type === 'label')) {
    assert.equal(label.children.some(child => child && typeof child === 'object' && child.type === 'p'), false, 'labels must not contain block children');
  }
  assert.equal(control(tree, 'enhancedThinking').props['aria-describedby'].endsWith('-enhancedThinking-hint'), true);
  assert.equal(control(tree, 'maxFiles').props['aria-describedby'].endsWith('-maxFiles-error'), true);
  ui.dispose();
});

test('an invalid number keeps its message and aria-invalid until the field changes', () => {
  const f = fixture();
  const ui = pluginFixture(f.form);
  const input = {
    value: '999999',
    checkValidity: () => true,
    setCustomValidity(message) { this.message = message; },
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
  };
  control(ui.render(), 'maxFiles').props.onBlur({ currentTarget: input });
  assert.ok(input.message.includes('20'));
  assert.equal(input['aria-invalid'], 'true');
  assert.equal(input.value, '999999');
  control(ui.render(), 'maxFiles').props.onInput({ currentTarget: input });
  assert.equal(input.message, '');
  assert.equal(input['aria-invalid'], undefined);
  ui.dispose();
});
