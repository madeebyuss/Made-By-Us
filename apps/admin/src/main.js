import './styles.css';
import { jsPDF } from 'jspdf';
import { applyPlugin } from 'jspdf-autotable';
applyPlugin(jsPDF);
window.jspdf = { jsPDF };
import { store } from './store.js';
async function boot() {
  try { await store.init(); } catch (error) { store.initError = error; }
  await import('./modules.js');
  await import('./legacy.js');
}
boot();
