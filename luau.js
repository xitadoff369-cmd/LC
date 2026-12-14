// luau.js: idioma Luau para Monaco (resaltado, autocompletado, errores y arreglos rápidos)
(function () {
  const KEYWORDS = ['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in',
    'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while', 'continue', 'export', 'type'];

  const SERVICES = ['Players', 'Workspace', 'ReplicatedStorage', 'ServerStorage', 'ServerScriptService',
    'StarterGui', 'StarterPack', 'StarterPlayer', 'Lighting', 'SoundService', 'RunService', 'TweenService',
    'UserInputService', 'DataStoreService', 'HttpService', 'MarketplaceService', 'CollectionService',
    'TextChatService', 'Debris', 'Teams'];

  const GLOBALS = ['game', 'workspace', 'script', 'task', 'Instance', 'Vector3', 'CFrame', 'Color3', 'UDim2',
    'Enum', 'math', 'string', 'table', 'print', 'warn', 'error', 'pcall', 'typeof', 'pairs', 'ipairs', 'tick', 'wait'];

  // Métodos de Roblox: [nombre, firma, texto a insertar]. Aparecen después de "." o ":"
  const METHODS = [
    ['GetService', '(name) → Service', 'GetService("${1:ServiceName}")'],
    ['WaitForChild', '(name) → Instance', 'WaitForChild("${1:Name}")'],
    ['FindFirstChild', '(name) → Instance?', 'FindFirstChild("${1:Name}")'],
    ['FindFirstChildOfClass', '(className)', 'FindFirstChildOfClass("${1:ClassName}")'],
    ['GetChildren', '() → {Instance}', 'GetChildren()'],
    ['GetDescendants', '() → {Instance}', 'GetDescendants()'],
    ['Clone', '() → Instance', 'Clone()'],
    ['Destroy', '()', 'Destroy()'],
    ['IsA', '(className) → boolean', 'IsA("${1:ClassName}")'],
    ['Connect', '(fn) → RBXScriptConnection', 'Connect(function(${1})\n\t$0\nend)'],
    ['Once', '(fn)', 'Once(function(${1})\n\t$0\nend)'],
    ['Disconnect', '()', 'Disconnect()'],
    ['Wait', '() → yields', 'Wait()'],
    ['FireServer', '(...)', 'FireServer(${1})'],
    ['FireClient', '(player, ...)', 'FireClient(${1:player})'],
    ['FireAllClients', '(...)', 'FireAllClients(${1})'],
    ['InvokeServer', '(...)', 'InvokeServer(${1})'],
    ['SetAttribute', '(name, value)', 'SetAttribute("${1:Name}", ${2:value})'],
    ['GetAttribute', '(name)', 'GetAttribute("${1:Name}")'],
    ['Play', '()', 'Play()'],
    ['Stop', '()', 'Stop()'],
    ['Kick', '(message)', 'Kick("${1:Mensaje}")'],
  ];

  // Fragmentos: escribes el nombre y Enter inserta el bloque completo
  const SNIPPETS = [
    ['function', 'function ${1:nombre}(${2})\n\t$0\nend'],
    ['if', 'if ${1:condicion} then\n\t$0\nend'],
    ['for', 'for ${1:i} = 1, ${2:10} do\n\t$0\n\ttask.wait(0.01)\nend'],
    ['while', 'while ${1:true} do\n\t$0\n\ttask.wait(0.01)\nend'],
    ['pcall', 'local ok, err = pcall(function()\n\t$0\nend)'],
    ['touched', '${1:part}.Touched:Connect(function(${2:hit})\n\t$0\nend)'],
  ];

  const KNOWN = new Set([...KEYWORDS, ...GLOBALS, ...SERVICES, ...METHODS.map(m => m[0])]);
  const OWNER = 'luau';
  let monacoRef = null;

  // Distancia de Levenshtein: cuántos cambios hay entre dos palabras
  function dist(a, b) {
    a = a.toLowerCase(); b = b.toLowerCase();
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = d[0];
      d[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = d[j];
        d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return d[b.length];
  }

  // Oculta comentarios y textos ("...") manteniendo las posiciones, para no analizar su contenido
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  function mask(text) {
    let out = '', i = 0;
    while (i < text.length) {
      const c = text[i], n = text[i + 1];
      let end;
      if (c === '-' && n === '-') {
        if (text[i + 2] === '[' && text[i + 3] === '[') {
          end = text.indexOf(']]', i + 4); end = end < 0 ? text.length : end + 2;
        } else {
          end = text.indexOf('\n', i); if (end < 0) end = text.length;
        }
      } else if (c === '"' || c === "'") {
        end = i + 1;
        while (end < text.length && text[end] !== c && text[end] !== '\n') end += text[end] === '\\' ? 2 : 1;
        end = Math.min(end + 1, text.length);
      } else if (c === '[' && n === '[') {
        end = text.indexOf(']]', i + 2); end = end < 0 ? text.length : end + 2;
      } else {
        out += c; i++; continue;
      }
      out += blank(text.slice(i, end));
      i = end;
    }
    return out;
  }

  // Revisión en tiempo real: bloques sin cerrar, "end" sobrantes y palabras mal escritas
  function lint(model) {
    const src = mask(model.getValue());
    const markers = [], stack = [];
    const at = (idx) => model.getPositionAt(idx);
    const mark = (idx, len, message, severity, code) => {
      const s = at(idx), e = at(idx + len);
      markers.push({ startLineNumber: s.lineNumber, startColumn: s.column,
        endLineNumber: e.lineNumber, endColumn: e.column, message, severity, code });
    };

    const re = /[A-Za-z_]\w*/g;
    let m;
    while ((m = re.exec(src))) {
      const w = m[0], idx = m.index;
      if (src[idx - 1] === '.' || src[idx - 1] === ':') continue; // nombres de miembros, no palabras clave
      const top = stack[stack.length - 1];
      switch (w) {
        case 'function': case 'if':
          stack.push({ kw: 'end', idx, w }); break;
        case 'while': case 'for':
          stack.push({ kw: 'end', idx, w, awaitDo: true }); break;
        case 'do':
          if (top && top.awaitDo) top.awaitDo = false;
          else stack.push({ kw: 'end', idx, w: 'do' });
          break;
        case 'repeat':
          stack.push({ kw: 'until', idx, w }); break;
        case 'until':
          if (top && top.kw === 'until') stack.pop();
          else mark(idx, 5, "'until' sin 'repeat' correspondiente", 8);
          break;
        case 'end':
          if (!top) mark(idx, 3, "'end' sobrante: no hay ningún bloque abierto", 8);
          else if (top.kw === 'end') stack.pop();
          else { mark(idx, 3, "Se esperaba 'until' para cerrar 'repeat'", 8); stack.pop(); }
          break;
        default:
          if (!KNOWN.has(w) && w.length >= 4) {
            const hit = [...KEYWORDS, ...GLOBALS].find((k) => {
              const d = dist(w, k);
              return d > 0 && d <= (w.length <= 5 ? 1 : 2);
            });
            if (hit) mark(idx, w.length, `¿Quisiste decir '${hit}'?`, 4, 'typo:' + hit);
          }
      }
    }

    // Lo que quedó abierto al final del archivo
    for (const b of stack) {
      const line = at(b.idx).lineNumber;
      const need = b.kw === 'until' ? "'until'" : "'end'";
      mark(b.idx, b.w.length, `Falta ${need} para cerrar '${b.w}' (abierto en la línea ${line})`, 8,
        b.kw === 'end' ? 'missing-end' : 'missing-until');
    }

    monacoRef.editor.setModelMarkers(model, OWNER, markers);
  }

  // Autocompletado: métodos tras "." o ":", y en otro caso palabras clave, servicios, fragmentos y palabras repetidas
  function completions(model, position) {
    const K = monacoRef.languages.CompletionItemKind;
    const word = model.getWordUntilPosition(position);
    const range = new monacoRef.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
    const before = model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1);
    const items = [];
    const seen = new Set();
    const add = (label, kind, detail, insert, snippet, sort) => {
      if (seen.has(label)) return;
      seen.add(label);
      items.push({
        label, kind, detail, range, sortText: sort || label,
        insertText: insert || label,
        insertTextRules: snippet ? monacoRef.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
      });
    };

    if (/[.:]$/.test(before)) {
      for (const [name, detail, insert] of METHODS) add(name, K.Method, detail, insert, true, '0' + name);
      return { suggestions: items };
    }

    for (const [name, insert] of SNIPPETS) add(name, K.Snippet, 'Fragmento de código', insert, true, '0' + name);
    for (const k of KEYWORDS) add(k, K.Keyword, 'Palabra clave', null, false, '1' + k);
    for (const g of GLOBALS) add(g, K.Variable, 'Global de Roblox', null, false, '2' + g);
    for (const s of SERVICES) add(s, K.Module, 'Servicio', null, false, '2' + s);

    // Palabras repetidas en el script (aparecen 2 o más veces)
    const freq = new Map();
    const re = /[A-Za-z_]\w{2,}/g;
    let m;
    const text = model.getValue();
    while ((m = re.exec(text))) freq.set(m[0], (freq.get(m[0]) || 0) + 1);
    [...freq.entries()]
      .filter(([w, c]) => c >= 2 && w !== word.word)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 300)
      .forEach(([w, c]) => add(w, K.Text, `Repetida ×${c}`, null, false, '3' + String(9999 - c).padStart(4, '0') + w));

    return { suggestions: items };
  }

  // Arreglos rápidos (Ctrl+.): corregir palabra mal escrita o agregar el "end" que falta
  function quickFixes(model, range) {
    const actions = [];
    const markers = monacoRef.editor.getModelMarkers({ resource: model.uri, owner: OWNER })
      .filter((m) => m.startLineNumber <= range.endLineNumber && m.endLineNumber >= range.startLineNumber);

    for (const m of markers) {
      if (typeof m.code !== 'string') continue;
      let textEdit = null, title = null;
      if (m.code.startsWith('typo:')) {
        const fixed = m.code.slice(5);
        textEdit = { range: m, text: fixed };
        title = `Cambiar por '${fixed}'`;
      } else if (m.code === 'missing-end') {
        const last = model.getLineCount(), col = model.getLineMaxColumn(last);
        textEdit = { range: { startLineNumber: last, startColumn: col, endLineNumber: last, endColumn: col }, text: '\nend' };
        title = "Agregar 'end' al final del script";
      }
      if (!textEdit) continue;
      actions.push({
        title, kind: 'quickfix', diagnostics: [m], isPreferred: true,
        edit: { edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit }] },
      });
    }
    return { actions, dispose() {} };
  }

  function register(monaco) {
    monacoRef = monaco;

    monaco.languages.register({ id: 'luau', extensions: ['.lua', '.luau'], aliases: ['Luau'] });

    monaco.languages.setLanguageConfiguration('luau', {
      comments: { lineComment: '--', blockComment: ['--[[', ']]'] },
      brackets: [['{', '}'], ['[', ']'], ['(', ')']],
      autoClosingPairs: [
        { open: '{', close: '}' }, { open: '[', close: ']' }, { open: '(', close: ')' },
        { open: '"', close: '"', notIn: ['string'] }, { open: "'", close: "'", notIn: ['string'] },
      ],
      indentationRules: {
        increaseIndentPattern: /^\s*(local\s+)?(function|if|for|while|else|elseif|repeat)\b.*$|\bdo\s*$|\bthen\s*$/,
        decreaseIndentPattern: /^\s*(end|else|elseif|until)\b/,
      },
    });

    // Resaltado de sintaxis al estilo de Roblox Studio
    monaco.languages.setMonarchTokensProvider('luau', {
      keywords: KEYWORDS,
      builtins: [...GLOBALS, ...SERVICES],
      tokenizer: {
        root: [
          [/--\[\[/, 'comment', '@blockComment'],
          [/--.*$/, 'comment'],
          [/\[\[/, 'string', '@longString'],
          [/[A-Za-z_]\w*/, { cases: { '@keywords': 'keyword', '@builtins': 'predefined', '@default': 'identifier' } }],
          [/([.:])([A-Za-z_]\w*)/, ['operator', 'method']],
          [/\d+(\.\d+)?([eE][-+]?\d+)?/, 'number'],
          [/"/, 'string', '@dqString'],
          [/'/, 'string', '@sqString'],
          [/[{}()\[\]]/, '@brackets'],
          [/[=<>~+\-*\/%^#.:,;]+/, 'operator'],
        ],
        blockComment: [[/[^\]]+/, 'comment'], [/\]\]/, 'comment', '@pop'], [/\]/, 'comment']],
        longString: [[/[^\]]+/, 'string'], [/\]\]/, 'string', '@pop'], [/\]/, 'string']],
        dqString: [[/[^\\"]+/, 'string'], [/\\./, 'string.escape'], [/"/, 'string', '@pop']],
        sqString: [[/[^\\']+/, 'string'], [/\\./, 'string.escape'], [/'/, 'string', '@pop']],
      },
    });

    monaco.editor.defineTheme('luau-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'keyword', foreground: 'C586C0', fontStyle: 'bold' },
        { token: 'predefined', foreground: '4EC9B0' },
        { token: 'method', foreground: 'DCDCAA' },
        { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
        { token: 'string', foreground: 'CE9178' },
        { token: 'string.escape', foreground: 'D7BA7D' },
        { token: 'number', foreground: 'B5CEA8' },
      ],
      colors: { 'editor.background': '#1e1e1e' },
    });

    monaco.languages.registerCompletionItemProvider('luau', {
      triggerCharacters: ['.', ':'],
      provideCompletionItems: completions,
    });
    monaco.languages.registerCodeActionProvider('luau', { provideCodeActions: quickFixes });
  }

  window.Luau = { register, lint };
})();
