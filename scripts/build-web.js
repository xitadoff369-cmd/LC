// Copia la interfaz web (y Monaco) a la carpeta www/, que Capacitor empaqueta en la app Android
const fs = require('fs');
const path = require('path');

const out = 'www';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const file of ['index.html', 'luau.js', 'storage.js', 'renderer.js']) {
  fs.copyFileSync(file, path.join(out, file));
}

fs.cpSync('node_modules/monaco-editor/min/vs', path.join(out, 'monaco', 'vs'), { recursive: true });

console.log('www/ lista');
