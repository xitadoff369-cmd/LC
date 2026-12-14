// storage.js: guardado automático en el almacenamiento local de la app (WebView de Android)
const STORAGE_KEY = 'luau-studio-tabs';

window.storage = {
  load: async () => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch {
      return null; // Primera vez: no hay datos todavía
    }
  },
  save: async (data) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  },
};
