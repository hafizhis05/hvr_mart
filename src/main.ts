import './style.css';
import { SimulationStore } from './store/simulationStore';
import { AppUI } from './ui/appUI';

const rootEl = document.getElementById('app');
if (!rootEl) {
  throw new Error('Elemen #app tidak ditemukan pada index.html.');
}

const store = new SimulationStore();
const appUI = new AppUI(rootEl, store);

window.addEventListener('beforeunload', () => {
  appUI.dispose();
});
