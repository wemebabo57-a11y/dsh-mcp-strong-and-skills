import { parseKnowledgeConfig, normalizeProjectRoot } from '../src/knowledge-config.mjs';

export const KNOWLEDGE_EN = Object.freeze({
  knowledgeTitle: 'Projects & knowledge',
  knowledgeHint: 'Project cards and knowledge sources live in this profile and are shared by every session that uses these settings.',
  knowledgeBudget: 'At most 50 projects and 80 sources, and the saved value must stay under 64 KiB.',
  knowledgeEmpty: 'No projects or knowledge sources yet.',
  knowledgeEdit: 'Edit',
  projectAdd: 'Add project',
  projectName: 'Name',
  projectRoot: 'Local root',
  projectNotes: 'Notes',
  projectSave: 'Save project',
  projectDelete: 'Delete project',
  libraryAdd: 'Add knowledge source',
  libraryName: 'Name',
  libraryId: 'Id',
  libraryKind: 'Kind',
  libraryLocal: 'Local',
  libraryGithub: 'GitHub',
  libraryLocation: 'Location',
  libraryRef: 'Ref',
  libraryScope: 'Project',
  libraryGlobal: 'All projects',
  librarySave: 'Save source',
  libraryDelete: 'Delete source',
  knowledgeLocalHint: 'A private source belongs to one saved project root.',
  knowledgeDamaged: 'The saved project and knowledge value cannot be read, so it is shown as raw text instead of editable cards.',
  knowledgeDamagedRaw: 'Saved value (read-only)',
  knowledgeRestore: 'Restore last valid value',
  knowledgeRestoreMissing: 'No earlier valid value is available in this page session; clear the value instead.',
  knowledgeClear: 'Clear projects and sources',
  knowledgeConfirmClear: 'Confirm clear',
  knowledgeCancel: 'Cancel',
  knowledgeClearHint: 'This removes every project card and knowledge source from this profile and cannot be undone.',
  knowledgeSaveFailed: 'Could not save this change; the saved value was kept.',
});

export const KNOWLEDGE_ZH = Object.freeze({
  knowledgeTitle: '项目与知识库',
  knowledgeHint: '项目卡片与知识库源保存在本 profile 中，所有使用这套设置的会话共享。',
  knowledgeBudget: '最多 50 个项目、80 个知识库源，保存值不得超过 64 KiB。',
  knowledgeEmpty: '还没有项目或知识库源。',
  knowledgeEdit: '编辑',
  projectAdd: '添加项目',
  projectName: '名称',
  projectRoot: '本地根目录',
  projectNotes: '备注',
  projectSave: '保存项目',
  projectDelete: '删除项目',
  libraryAdd: '添加知识库',
  libraryName: '名称',
  libraryId: '标识',
  libraryKind: '类型',
  libraryLocal: '本地',
  libraryGithub: 'GitHub',
  libraryLocation: '位置',
  libraryRef: '引用',
  libraryScope: '所属项目',
  libraryGlobal: '全部项目',
  librarySave: '保存知识库',
  libraryDelete: '删除知识库',
  knowledgeLocalHint: '私有知识库必须归属于一个已保存的项目根目录。',
  knowledgeDamaged: '保存的项目与知识库配置已无法解析，这里改为显示原始文本，不再提供可编辑卡片。',
  knowledgeDamagedRaw: '保存的原始值（只读）',
  knowledgeRestore: '恢复上次可用配置',
  knowledgeRestoreMissing: '本次页面会话中还没有可用的历史配置，请改为清空该值。',
  knowledgeClear: '清空项目与知识库',
  knowledgeConfirmClear: '确认清空',
  knowledgeCancel: '取消',
  knowledgeClearHint: '这会删除本 profile 中的全部项目卡片与知识库源，且无法撤销。',
  knowledgeSaveFailed: '这次修改没有保存成功，原值仍然保留。',
});

/*
 * Presentation-only state for the knowledge panel: the last value this surface
 * could parse, per-form save failures, and pending destructive confirmations.
 * It lives outside React so a repaint can surface the outcome without adding
 * hooks to this dependency-free renderer, and it records the text it was
 * produced for so a successful write retires it.
 */
const knowledgeUi = new Map();

/** Drop per-surface state (a disposed surface must not leak into the next one). */
export function resetKnowledgeUi() {
  knowledgeUi.clear();
}

/** Error nodes carry their own id, so the control can point at them without a DOM query. */
function errorNode(errorId) {
  return typeof document === 'undefined' ? null : document.getElementById(errorId);
}

/**
 * Native validity text is kept on the control until the user edits it: clearing
 * it immediately makes the message impossible to re-read, and aria-invalid plus
 * the inline node give it a visible, discoverable home.
 */
export function showFieldError(control, errorId, message) {
  if (!control) return;
  if (typeof control.setCustomValidity === 'function') control.setCustomValidity(message);
  if (typeof control.setAttribute === 'function') control.setAttribute('aria-invalid', 'true');
  const node = errorNode(errorId);
  if (node) { node.textContent = message; node.hidden = false; }
}

export function clearFieldError(control, errorId) {
  if (!control) return;
  if (typeof control.setCustomValidity === 'function') control.setCustomValidity('');
  if (typeof control.removeAttribute === 'function') control.removeAttribute('aria-invalid');
  const node = errorNode(errorId);
  if (node) { node.textContent = ''; node.hidden = true; }
}

export function createKnowledgeEditor(h) {
  return function KnowledgeEditor(props) {
    const text = typeof props.text === 'string' ? props.text : '';
    const disabled = props.disabled === true;
    const busy = props.busy === true;
    const surfaceId = props.surfaceId;
    const t = key => props.t(key);
    const notify = () => { if (typeof props.refresh === 'function') props.refresh(); };
    const stateKey = suffix => surfaceId + '|' + suffix;
    const errorId = name => surfaceId + '-knowledge-' + name + '-error';

    // A hand-edited or older profile must not take the whole settings page down.
    let settings = { projects: [], libraries: [] };
    let damaged = '';
    try { settings = parseKnowledgeConfig(text); }
    catch (cause) { damaged = (cause && cause.message) || String(cause); }

    const restoreKey = stateKey('restore');
    if (!damaged) knowledgeUi.set(restoreKey, text);
    const recoverable = damaged ? knowledgeUi.get(restoreKey) : '';

    const failure = suffix => {
      const entry = knowledgeUi.get(stateKey('error:' + suffix));
      return entry && entry.text === text ? entry.message : '';
    };
    const confirming = suffix => knowledgeUi.get(stateKey('confirm:' + suffix)) === true;
    const askConfirm = (suffix, on) => {
      const key = stateKey('confirm:' + suffix);
      if (on) knowledgeUi.set(key, true);
      else knowledgeUi.delete(key);
      notify();
    };

    const value = (form, name) => {
      const control = form && form.elements ? form.elements.namedItem(name) : null;
      return String(control && control.value !== undefined ? control.value : '').trim();
    };
    const controlOf = (form, name) => (form && form.elements ? form.elements.namedItem(name) : null);

    const parsed = raw => {
      try { return parseKnowledgeConfig(raw === undefined || raw === null ? '' : raw); }
      catch { return { projects: [], libraries: [] }; }
    };

    /*
     * Every write re-reads the Host value inside the controller's per-field
     * queue and merges into it, so two saves started from the same rendered
     * snapshot cannot drop each other's project cards.
     */
    const commit = async (suffix, change) => {
      let reason = '';
      const accepted = await props.update('knowledgeConfig', current => {
        let next;
        try { next = parseKnowledgeConfig(JSON.stringify(change(parsed(current)))); }
        catch (cause) { reason = (cause && cause.message) || String(cause); throw cause; }
        return JSON.stringify(next);
      });
      const key = stateKey('error:' + suffix);
      if (accepted) knowledgeUi.delete(key);
      else knowledgeUi.set(key, { text, message: reason || t('knowledgeSaveFailed') });
      notify();
      return accepted;
    };

    const clearAll = suffix => commit(suffix, () => ({ projects: [], libraries: [] }));
    const restoreValue = () => {
      let restored;
      try { restored = parseKnowledgeConfig(recoverable || ''); }
      catch { return Promise.resolve(false); }
      return commit('restore', () => restored);
    };

    function field(prefix, name, label, initial, max, multiline, required) {
      const fieldId = surfaceId + '-' + prefix + '-' + name;
      const id = errorId(prefix + '-' + name);
      const shared = {
        id: fieldId, name, defaultValue: initial || '', maxLength: max,
        disabled, required: required === true, 'aria-describedby': id,
        onInput: event => { clearFieldError(event.currentTarget, id); },
      };
      return h('div', { className: 'strong-knowledge__field', key: name },
        h('label', { htmlFor: fieldId }, t(label)),
        multiline ? h('textarea', { ...shared, rows: 4 }) : h('input', { ...shared, type: 'text' }),
        h('p', { className: 'strong-settings__field-error', id, role: 'alert', hidden: true }, ''));
    }

    function selectField(prefix, name, label, options, current) {
      const fieldId = surfaceId + '-' + prefix + '-' + name;
      return h('div', { className: 'strong-knowledge__field', key: name },
        h('label', { htmlFor: fieldId }, t(label)),
        h('select', { id: fieldId, name, defaultValue: current || '', disabled, onInput: event => { clearFieldError(event.currentTarget, ''); } },
          ...options.map(([option, text]) => h('option', { key: option, value: option }, text))));
    }

    function confirmBlock(suffix) {
      if (!confirming(suffix)) {
        return h('button', { type: 'button', disabled, onClick: () => askConfirm(suffix, true) }, t('knowledgeClear'));
      }
      return h('div', { className: 'strong-knowledge__confirm' },
        h('span', { className: 'strong-settings__hint' }, t('knowledgeClearHint')),
        h('button', { type: 'button', disabled, onClick: () => { askConfirm(suffix, false); void clearAll(suffix); } }, t('knowledgeConfirmClear')),
        h('button', { type: 'button', disabled, onClick: () => askConfirm(suffix, false) }, t('knowledgeCancel')));
    }

    function scopeOptions() {
      return [['global', t('libraryGlobal')], ...settings.projects.map(project => [project.root, project.name || project.root])];
    }

    function projectForm(project, index) {
      const prefix = 'project-' + (index === undefined ? 'new' : index);
      const message = failure(prefix);
      const id = errorId(prefix + '-root');
      return h('form', {
        key: prefix + text,
        onSubmit: event => {
          event.preventDefault();
          const form = event.currentTarget;
          let root;
          try { root = normalizeProjectRoot(value(form, 'root')); }
          catch (cause) { showFieldError(controlOf(form, 'root'), id, (cause && cause.message) || String(cause)); return; }
          clearFieldError(controlOf(form, 'root'), id);
          const next = { root, name: value(form, 'name'), notes: value(form, 'notes') };
          void commit(prefix, current => {
            const at = project ? current.projects.findIndex(item => item.root === project.root) : -1;
            const projects = at === -1
              ? [...current.projects, next]
              : current.projects.map((item, position) => (position === at ? next : item));
            const libraries = current.libraries.map(item => (project && item.scope === project.root ? { ...item, scope: root } : item));
            return { projects, libraries };
          });
        },
      },
      message ? h('p', { className: 'strong-settings__field-error', role: 'alert' }, message) : null,
      field(prefix, 'name', 'projectName', project && project.name, 80, false, true),
      field(prefix, 'root', 'projectRoot', project && project.root, 1000, false, true),
      field(prefix, 'notes', 'projectNotes', project && project.notes, 1200, true, false),
      h('button', { type: 'submit', disabled }, t('projectSave')),
      project ? h('button', {
        type: 'button',
        disabled,
        onClick: () => {
          void commit(prefix, current => ({
            projects: current.projects.filter(item => item.root !== project.root),
            libraries: current.libraries.filter(item => item.scope !== project.root),
          }));
        },
      }, t('projectDelete')) : null);
    }

    function libraryForm(library, index) {
      const prefix = 'library-' + (index === undefined ? 'new' : index);
      const message = failure(prefix);
      return h('form', {
        key: prefix + text,
        onSubmit: event => {
          event.preventDefault();
          const form = event.currentTarget;
          const next = {
            id: value(form, 'id'), name: value(form, 'name'), kind: value(form, 'kind'),
            location: value(form, 'location'), ref: value(form, 'ref'), scope: value(form, 'scope'),
          };
          void commit(prefix, current => {
            const at = library ? current.libraries.findIndex(item => item.id === library.id) : -1;
            const libraries = at === -1
              ? [...current.libraries, next]
              : current.libraries.map((item, position) => (position === at ? next : item));
            return { ...current, libraries };
          });
        },
      },
      message ? h('p', { className: 'strong-settings__field-error', role: 'alert' }, message) : null,
      field(prefix, 'name', 'libraryName', library && library.name, 80, false, true),
      field(prefix, 'id', 'libraryId', library && library.id, 48, false, true),
      selectField(prefix, 'kind', 'libraryKind', [['local', t('libraryLocal')], ['github', t('libraryGithub')]], library ? library.kind : 'local'),
      field(prefix, 'location', 'libraryLocation', library && library.location, 1000, false, true),
      field(prefix, 'ref', 'libraryRef', library && library.ref, 150, false, false),
      selectField(prefix, 'scope', 'libraryScope', scopeOptions(), library ? library.scope : 'global'),
      h('button', { type: 'submit', disabled }, t('librarySave')),
      library ? h('button', {
        type: 'button',
        disabled,
        onClick: () => {
          void commit(prefix, current => ({
            ...current,
            libraries: current.libraries.filter(item => item.id !== library.id),
          }));
        },
      }, t('libraryDelete')) : null);
    }

    const heading = [
      h('h3', null, t('knowledgeTitle')),
      h('p', { className: 'strong-settings__hint' }, t('knowledgeHint')),
      h('p', { className: 'strong-settings__hint' }, t('knowledgeBudget')),
    ];
    const surface = (extra) => h('div', {
      id: surfaceId + '-knowledgeConfig',
      className: 'strong-settings__group strong-knowledge',
      'aria-busy': busy ? 'true' : 'false',
    }, ...heading, ...extra);

    if (damaged) {
      const canRestore = typeof recoverable === 'string' && recoverable.length > 0;
      return surface([
        h('div', { className: 'strong-settings__field-error', role: 'alert', key: 'damaged' },
          h('p', null, t('knowledgeDamaged')),
          h('p', { className: 'strong-settings__hint' }, damaged)),
        h('div', { className: 'strong-knowledge__field', key: 'raw' },
          h('label', { htmlFor: surfaceId + '-knowledge-raw' }, t('knowledgeDamagedRaw')),
          h('textarea', { id: surfaceId + '-knowledge-raw', className: 'strong-knowledge__raw', readOnly: true, rows: 6, defaultValue: text })),
        h('div', { className: 'strong-knowledge__actions', key: 'restore' },
          h('button', { type: 'button', disabled: disabled || !canRestore, onClick: () => { void restoreValue(); } }, t('knowledgeRestore')),
          confirmBlock('damaged')),
        canRestore ? null : h('p', { className: 'strong-settings__hint', key: 'missing' }, t('knowledgeRestoreMissing')),
      ]);
    }

    const empty = settings.projects.length === 0 && settings.libraries.length === 0;
    return surface([
      empty ? h('p', { className: 'strong-settings__hint', key: 'empty' }, t('knowledgeEmpty')) : null,
      ...settings.projects.map((project, index) => h('details', { key: project.root },
        h('summary', null, project.name + ' · ' + t('knowledgeEdit')),
        projectForm(project, index))),
      h('details', { key: 'project-new' }, h('summary', null, t('projectAdd')), projectForm()),
      ...settings.libraries.map((library, index) => h('details', { key: library.id },
        h('summary', null, library.name + ' · ' + t('knowledgeEdit')),
        libraryForm(library, index))),
      h('details', { key: 'library-new' },
        h('summary', null, t('libraryAdd')),
        h('p', { className: 'strong-settings__hint' }, t('knowledgeLocalHint')),
        libraryForm()),
      empty ? null : h('div', { className: 'strong-knowledge__actions', key: 'clear' }, confirmBlock('all')),
    ]);
  };
}
