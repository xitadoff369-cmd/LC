// renderer.js: pestañas, editor, guardado automático y barra de estado
let editor = null;
const tabs = [];          // { id, name, model, view, lintTimer }
let activeId = null;
let saveTimer = null;

const $ = (id) => document.getElementById(id);
const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const setStatus = (text) => { $('status-save').textContent = text; };

const DEMO = `-- Bienvenido a Luau Studio Editor
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

Players.PlayerAdded:Connect(function(player)
\tprint("Entró " .. player.Name)
end)

for i = 1, 3 do
\ttask.wait(0.01)
end
`;

// ---------- Pestañas ----------

function createTab(name, content = '', id = newId()) {
  const model = monaco.editor.createModel(content, 'luau');
  const tab = { id, name, model, view: null, lintTimer: null };
  // Cada cambio: guardar (con retraso) y revisar errores en tiempo real
  model.onDidChangeContent(() => {
    scheduleSave();
    clearTimeout(tab.lintTimer);
    tab.lintTimer = setTimeout(() => Luau.lint(model), 300);
  });
  tabs.push(tab);
  return tab;
}

function activate(id) {
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return;
  const prev = tabs.find((t) => t.id === activeId);
  if (prev) prev.view = editor.saveViewState();
  activeId = id;
  editor.setModel(tab.model);
  if (tab.view) editor.restoreViewState(tab.view);
  editor.focus();
  renderTabs();
  updateErrors();
}

function renderTabs() {
  const bar = $('tabs');
  bar.innerHTML = '';
  for (const tab of tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (tab.id === activeId ? ' active' : '');

    const label = document.createElement('span');
    label.textContent = tab.name;
    // Doble clic para renombrar
    label.ondblclick = (e) => {
      e.stopPropagation();
      label.contentEditable = 'true';
      label.focus();
      window.getSelection().selectAllChildren(label);
    };
    label.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); label.blur(); } };
    label.onblur = () => {
      label.contentEditable = 'false';
      const v = label.textContent.trim();
      if (v && v !== tab.name) { tab.name = v; scheduleSave(); }
      label.textContent = tab.name;
    };

    const close = document.createElement('button');
    close.className = 'close';
    close.textContent = '×';
    close.title = 'Cerrar pestaña (Ctrl+W)';
    close.onclick = (e) => { e.stopPropagation(); closeTab(tab.id); };

    el.append(label, close);
    el.onclick = () => { if (label.contentEditable !== 'true') activate(tab.id); };
    bar.appendChild(el);
  }
}

function nextName() {
  let n = 1;
  while (tabs.some((t) => t.name === `Script${n}`)) n++;
  return `Script${n}`;
}

function newTab() {
  const tab = createTab(nextName());
  Luau.lint(tab.model);
  activate(tab.id);
  scheduleSave();
}

function closeTab(id) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const [tab] = tabs.splice(i, 1);
  tab.model.dispose();
  if (tabs.length === 0) newTab();
  else if (id === activeId) activate(tabs[Math.max(0, i - 1)].id);
  else renderTabs();
  scheduleSave();
}

// ---------- Guardado automático ----------

function scheduleSave() {
  setStatus('Editando…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 500);
}

async function saveNow() {
  const active = tabs.find((t) => t.id === activeId);
  if (active) active.view = editor.saveViewState();
  const data = {
    activeId,
    tabs: tabs.map((t) => ({ id: t.id, name: t.name, content: t.model.getValue() })),
  };
  try {
    await window.storage.save(data);
    setStatus('Guardado automático ✓ ' + new Date().toLocaleTimeString());
  } catch (err) {
    setStatus('Error al guardar: ' + err.message);
  }
}

async function loadAll() {
  let data = null;
  try { data = await window.storage.load(); } catch (_) { /* sin datos previos */ }

  if (data && Array.isArray(data.tabs) && data.tabs.length) {
    for (const t of data.tabs) Luau.lint(createTab(t.name, t.content, t.id).model);
    const wanted = data.tabs.some((t) => t.id === data.activeId) ? data.activeId : tabs[0].id;
    activate(wanted);
  } else {
    Luau.lint(createTab('Script1', DEMO).model);
    activate(tabs[0].id);
  }
  setStatus('Listo');
}

// ---------- Barra de estado ----------

function updateErrors() {
  const model = editor.getModel();
  if (!model) return;
  const ms = monaco.editor.getModelMarkers({ resource: model.uri });
  const errors = ms.filter((m) => m.severity === monaco.MarkerSeverity.Error).length;
  const warns = ms.filter((m) => m.severity === monaco.MarkerSeverity.Warning).length;
  $('status-errors').textContent = `✖ ${errors} ⚠ ${warns}`;
}

// ---------- Inicio (lo llama Monaco cuando está listo) ----------

window.initEditor = function () {
  Luau.register(monaco);

  editor = monaco.editor.create($('editor'), {
    theme: 'luau-dark',
    automaticLayout: true,
    fontSize: window.innerWidth > 700 ? 15 : 13,
    fontFamily: 'Consolas, "Courier New", monospace',
    minimap: { enabled: window.innerWidth > 700 },
    tabSize: 4,
    insertSpaces: false,
    scrollBeyondLastLine: false,
    bracketPairColorization: { enabled: true },
    quickSuggestions: { other: true, comments: false, strings: false },
    suggestOnTriggerCharacters: true,
    wordBasedSuggestions: 'off', // usamos nuestro propio autocompletado de palabras
    acceptSuggestionOnEnter: 'on',
  });

  monaco.editor.onDidChangeMarkers(updateErrors);
  editor.onDidChangeCursorPosition((e) => {
    $('status-pos').textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`;
  });

  $('btn-new').onclick = newTab;

  // Atajos (fase de captura para que Monaco no los consuma)
  window.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const k = e.key.toLowerCase();
    if (k === 't') { e.preventDefault(); newTab(); }
    else if (k === 'w') { e.preventDefault(); if (activeId) closeTab(activeId); }
    else if (k === 's') { e.preventDefault(); saveNow(); }
  }, true);

  // En Android la app se pausa en vez de cerrarse: guardamos al salir
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

  loadAll();
};
