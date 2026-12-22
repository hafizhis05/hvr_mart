import {
  CameraPreset,
  FixtureId,
  FlowEventType,
  NavSection,
  ProductId,
  ReceiptCondition,
  SimulationSnapshot,
  StaffStatusSnapshot,
  StaffTeam,
  StockLocation,
  TruckStatusSnapshot,
  ZoneId,
} from '../types/inventory';
import { FIXTURE_LABELS, FIXTURE_TO_DEFAULT_PRODUCT, ZONE_CATALOG } from '../simulation/productCatalog';
import { SimulationStore } from '../store/simulationStore';
import { HvrMartScene, ProjectedLabel } from '../scene/hvrScene';
import { CASHIER_PROFILE } from '../simulation/staffCatalog';
import { getUnexpiredBatchQty, isBatchNearExpiry } from '../simulation/systemDynamics';
import {
  drawFlowTotalsBarChart,
  drawProductComparisonChart,
  drawStockLineChart,
} from '../charts/stockCharts';

const HVR_LOGO_URL = new URL('../../logo/logo.png', import.meta.url).href;

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: string }> = [
  { id: 'dashboard', label: 'Dashboard', icon: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>' },
  { id: 'visualisasi', label: 'Simulasi 3D', icon: '<path d="M12 2L3 7v10l9 5 9-5V7l-9-5z"/><path d="M3 7l9 5 9-5"/><path d="M12 22V12"/>' },
  { id: 'karyawan', label: 'Karyawan (6)', icon: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a4 4 0 014-4h4a4 4 0 014 4v2"/><circle cx="17" cy="8" r="2.5"/><path d="M18 14a3 3 0 013 3v3"/>' },
  { id: 'persediaan', label: 'Data Persediaan', icon: '<path d="M3 6h18M3 12h18M3 18h18"/>' },
  { id: 'barang_keluar', label: 'Barang Keluar (Kasir)', icon: '<path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M12 11v6M9 14l3 3 3-3"/>' },
  { id: 'stock_flow', label: 'Stock and Flow', icon: '<rect x="3" y="4" width="6" height="6" rx="1"/><rect x="15" y="14" width="6" height="6" rx="1"/><path d="M9 7h4a2 2 0 012 2v5"/><path d="M13 12l2 2 2-2"/>' },
  { id: 'grafik', label: 'Grafik Persediaan', icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
  { id: 'riwayat', label: 'Riwayat Simulasi', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
  { id: 'informasi', label: 'Informasi Sistem', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>' },
];

const CAMERA_BUTTONS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'isometrik', label: 'Isometrik' },
  { id: 'atas', label: 'Atas' },
  { id: 'interior', label: 'Interior' },
  { id: 'gudang', label: 'Gudang' },
  { id: 'kasir', label: 'Kasir' },
  { id: 'depan_truk', label: 'Truk' },
  { id: 'reset', label: 'Reset' },
];
type CameraButtonId = CameraPreset | 'freecam' | 'k2';
const EXTRA_CAMERA_BUTTONS: Array<{ id: CameraButtonId; label: string }> = [
  { id: 'freecam', label: 'Freecam' },
  { id: 'k2', label: 'Mode K2' },
];

const LOG_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'BARANG_MASUK', label: 'Masuk Layak' },
  { id: 'RESTOCK_BERHASIL', label: 'Restock' },
  { id: 'BARANG_KELUAR', label: 'Barang Keluar' },
  { id: 'KEDALUWARSA', label: 'Kedaluwarsa' },
  { id: 'RETUR_KE_SUPPLIER', label: 'Retur ke Supplier' },
  { id: 'PEMUSNAHAN', label: 'Pemusnahan' },
  { id: 'PEMBUANGAN_KE_TEMPAT_SAMPAH', label: 'Ke Tempat Sampah' },
  { id: 'PENGANGKUTAN_SAMPAH', label: 'Diangkut Truk Sampah' },
  { id: 'RUSAK', label: 'Rusak' },
  { id: 'SALAH_KIRIM', label: 'Salah Kirim' },
  { id: 'STOK_GUDANG_KURANG', label: 'Stok Kurang' },
];

const TEAM_META: Array<{ id: StaffTeam; label: string; color: string }> = [
  { id: 'PENERIMAAN', label: 'K1 · Penerimaan', color: '#2563eb' },
  { id: 'RESTOCK', label: 'K2 · Restock', color: '#15803d' },
  { id: 'QC', label: 'K3 · Cek Expired & Rusak', color: '#ea580c' },
  { id: 'KASIR', label: 'K4 · Kasir', color: '#15803d' },
  { id: 'RETUR_PEMUSNAHAN', label: 'K5 · Retur', color: '#c2410c' },
  { id: 'PEMBUANGAN', label: 'K6 · Pembuangan', color: '#7f1d1d' },
];

function fmtIdNum(n: number): string {
  return n.toLocaleString('id-ID');
}

function nowLocalInputValue(): string {
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class AppUI {
  private root: HTMLElement;
  private store: SimulationStore;
  private scene: HvrMartScene | null = null;
  private activeSection: NavSection = 'dashboard';
  private activeCam: CameraPreset = 'isometrik';
  private sidebarCollapsed = false;
  private dockCollapsed = false;
  private showArrows = true;
  private showZoneLabels = true;
  private logFilter = 'ALL';
  private inventorySearch = '';
  private inventoryCategory = 'ALL';
  private latestSnap: SimulationSnapshot;
  private isDraggingParam = false;
  private advancedSettingsOpen = false;
  private outboundFeedback: { ok: boolean; msg: string } | null = null;
  private capacityFeedback: { ok: boolean; msg: string } | null = null;
  private productFeedback: { ok: boolean; msg: string } | null = null;
  private simulationStarted = false;
  private staffRefreshTimer = 0;

  // Persistent DOM refs
  private headerStatusEl!: HTMLElement;
  private sidebarEl!: HTMLElement;
  private sidebarBackdropEl!: HTMLElement;
  private viewportCardEl!: HTMLElement;
  private viewportAlertEl!: HTMLElement;
  private truckBadgeEl!: HTMLElement;
  private kpiStripEl!: HTMLElement;
  private pagePanelEl!: HTMLElement;
  private dockWrapEl!: HTMLElement;
  private dockToggleEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private overlayLayerEl!: HTMLElement;
  private modalHostEl!: HTMLElement;
  private playPauseBtn!: HTMLButtonElement;
  private sidebarToggleBtn!: HTMLButtonElement;
  private navButtons = new Map<NavSection, HTMLButtonElement>();
  private speedButtons = new Map<number, HTMLButtonElement>();
  private camButtons = new Map<CameraButtonId, HTMLButtonElement>();

  constructor(root: HTMLElement, store: SimulationStore) {
    this.root = root;
    this.store = store;
    this.latestSnap = store.getSnapshot();

    if (window.innerWidth < 900) {
      this.sidebarCollapsed = true;
    }

    this.buildShell();
    this.bindStaticHandlers();

    const mountEl = this.root.querySelector('#canvas-mount') as HTMLElement;
    this.scene = new HvrMartScene(mountEl, store, (callouts, zoneLabels) => {
      this.renderOverlayLabels(callouts, zoneLabels);
    });

    this.store.subscribe((snap) => {
      this.latestSnap = snap;
      this.updateHeaderAndDock(snap);
      if (this.activeSection === 'dashboard') {
        this.renderKpiStrip(snap);
      }
      this.renderInspector(snap);
      if (!this.isDraggingParam && this.isPageMode() && !this.isTypingInPageInput()) {
        this.renderPageContent(snap);
      }
    });

    this.staffRefreshTimer = window.setInterval(() => {
      this.updateTruckBadge();
      if (this.latestSnap.selectedId === 'delivery_truck') {
        this.renderInspector(this.latestSnap);
      }
      if (this.activeSection === 'dashboard') {
        this.renderKpiStrip(this.latestSnap);
      } else if (this.activeSection === 'karyawan') {
        this.renderPageContent(this.latestSnap);
      }
    }, 400);
    this.updateTruckBadge();
  }

  private isTypingInPageInput(): boolean {
    const active = document.activeElement;
    if (!active || !this.pagePanelEl.contains(active)) return false;
    return active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement;
  }

  private isPageMode(): boolean {
    return this.activeSection !== 'dashboard' && this.activeSection !== 'visualisasi';
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="app-shell">
        <header class="app-header">
          <div class="header-brand">
            <img class="brand-mark" src="${HVR_LOGO_URL}" alt="Logo HVR Mart" />
            <div class="brand-text-wrap">
              <span class="brand-title">HVR MART</span>
              <span class="brand-subtitle">Stock &amp; Flow · System Dynamics</span>
            </div>
          </div>
          <div class="header-right">
            <span id="hdr-status-text" class="header-status mono">H1 06:00<span class="status-period"> · Pagi</span> · Siap Dimulai</span>
            <button type="button" id="btn-toggle-sidebar" class="header-toggle-btn" aria-expanded="${!this.sidebarCollapsed}" aria-controls="sidebar">
              <svg class="hamburger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16"/>
              </svg>
              <span class="toggle-btn-label">${this.sidebarCollapsed ? 'Menu' : 'Tutup Menu'}</span>
            </button>
          </div>
        </header>

        <div class="workspace">
          <div id="sidebar-backdrop" class="sidebar-backdrop ${this.sidebarCollapsed ? '' : 'open'}" aria-hidden="true"></div>
          <aside id="sidebar" class="sidebar ${this.sidebarCollapsed ? 'collapsed' : ''}" aria-label="Navigasi Sistem">
            <div class="sidebar-mobile-head">
              <strong>Menu HVR Mart</strong>
              <button type="button" id="btn-close-sidebar-mobile" class="inspector-close" aria-label="Tutup Menu">×</button>
            </div>
            <nav class="nav-menu" aria-label="Navigasi Utama">
              <div class="nav-caption">NAVIGASI SISTEM</div>
              ${NAV_ITEMS.map(
                (n) => `
                  <button type="button" class="nav-item ${n.id === this.activeSection ? 'active' : ''}" data-nav="${n.id}">
                    <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${n.icon}</svg>
                    <span>${n.label}</span>
                  </button>
                `
              ).join('')}
            </nav>

            <div class="sidebar-footer-note">
              <strong>Data simulasi tersimpan lokal.</strong><br/>
              Stok masuk tercatat setelah proses bongkar K1 selesai.
            </div>
          </aside>

          <div class="main-stage">
            <section id="viewport-card" class="viewport-card" aria-label="Visualisasi 3D HVR Mart">
              <div class="viewport-canvas-wrap">
                <div id="canvas-mount" class="canvas-mount"></div>
                <div id="overlay-layer" class="overlay-layer"></div>

                <div class="viewport-badge">
                  <strong>Miniatur 3D HVR Mart</strong>
                  <span> · 6 Karyawan Operasional · Klik rak / zona gudang</span>
                </div>

                <div id="truck-status-badge" class="truck-status-badge" aria-live="polite"></div>

                <div id="viewport-alert" class="viewport-alert hidden" role="alert"></div>

                <div class="camera-toolbar" role="group" aria-label="Kontrol Kamera 3D">
                  ${CAMERA_BUTTONS.map(
                    (c) =>
                      `<button type="button" class="cam-btn ${c.id === this.activeCam ? 'active' : ''}" data-cam="${c.id}">${c.label}</button>`
                  ).join('')}
                  ${EXTRA_CAMERA_BUTTONS.map(
                    (c) => `<button type="button" class="cam-btn" data-cam="${c.id}">${c.label}</button>`
                  ).join('')}
                  <label class="quality-control">Grafis
                    <select id="graphics-quality" aria-label="Kualitas grafis">
                      <option value="normal" selected>Normal</option>
                      <option value="low">Rendah</option>
                    </select>
                  </label>
                </div>

                <aside id="inspector-card" class="inspector-card hidden" aria-live="polite"></aside>
              </div>

              <div id="bottom-dock-wrap" class="bottom-dock-wrap">
                <button type="button" id="btn-dock-toggle" class="dock-toggle">
                  Sembunyikan Kontrol
                </button>
                <div class="bottom-dock" role="group" aria-label="Kontrol Simulasi">
                  <div class="dock-group dock-row-primary">
                    <button type="button" id="btn-play-pause" class="ctrl-btn is-play">Mulai</button>
                    <button type="button" id="btn-reset" class="ctrl-btn btn-reset">Reset</button>
                    <button type="button" id="btn-step" class="ctrl-btn btn-step">+1 Jam</button>
                  </div>
                  <div class="dock-sep"></div>
                  <div class="dock-group dock-row-speed" role="group" aria-label="Kecepatan Simulasi">
                    <button type="button" class="ctrl-btn speed" data-speed="0.5">0.5x</button>
                    <button type="button" class="ctrl-btn speed active" data-speed="1">1x</button>
                    <button type="button" class="ctrl-btn speed" data-speed="2">2x</button>
                    <button type="button" class="ctrl-btn speed" data-speed="3">3x</button>
                  </div>
                  <div class="dock-sep"></div>
                  <div class="dock-group dock-row-actions" role="group" aria-label="Aksi Aliran Barang">
                    <button type="button" id="btn-act-masuk" class="ctrl-btn act-masuk">Barang Masuk</button>
                    <button type="button" id="btn-act-restock" class="ctrl-btn act-restock">Restock</button>
                    <button type="button" id="btn-act-keluar" class="ctrl-btn act-jual">Barang Keluar</button>
                    <button type="button" id="btn-act-exp" class="ctrl-btn act-exp">Kedaluwarsa</button>
                    <button type="button" id="btn-act-rusak" class="ctrl-btn act-rusak">Barang Rusak</button>
                  </div>
                </div>
              </div>
            </section>

            <section id="kpi-strip" class="kpi-strip" aria-label="Ringkasan Persediaan dan Karyawan"></section>
            <section id="page-panel" class="page-panel hidden-page"></section>
          </div>
        </div>

        <div id="modal-host" class="modal-host hidden" role="dialog" aria-modal="true"></div>
      </div>
    `;

    this.headerStatusEl = this.root.querySelector('#hdr-status-text') as HTMLElement;
    this.sidebarEl = this.root.querySelector('#sidebar') as HTMLElement;
    this.sidebarBackdropEl = this.root.querySelector('#sidebar-backdrop') as HTMLElement;
    this.sidebarToggleBtn = this.root.querySelector('#btn-toggle-sidebar') as HTMLButtonElement;
    this.viewportCardEl = this.root.querySelector('#viewport-card') as HTMLElement;
    this.viewportAlertEl = this.root.querySelector('#viewport-alert') as HTMLElement;
    this.truckBadgeEl = this.root.querySelector('#truck-status-badge') as HTMLElement;
    this.kpiStripEl = this.root.querySelector('#kpi-strip') as HTMLElement;
    this.pagePanelEl = this.root.querySelector('#page-panel') as HTMLElement;
    this.dockWrapEl = this.root.querySelector('#bottom-dock-wrap') as HTMLElement;
    this.dockToggleEl = this.root.querySelector('#btn-dock-toggle') as HTMLElement;
    this.inspectorEl = this.root.querySelector('#inspector-card') as HTMLElement;
    this.overlayLayerEl = this.root.querySelector('#overlay-layer') as HTMLElement;
    this.modalHostEl = this.root.querySelector('#modal-host') as HTMLElement;
    this.playPauseBtn = this.root.querySelector('#btn-play-pause') as HTMLButtonElement;

    this.root.querySelectorAll('[data-nav]').forEach((el) => {
      const id = (el as HTMLElement).dataset.nav as NavSection;
      this.navButtons.set(id, el as HTMLButtonElement);
    });
    this.root.querySelectorAll('.ctrl-btn.speed').forEach((el) => {
      this.speedButtons.set(Number((el as HTMLElement).dataset.speed), el as HTMLButtonElement);
    });
    this.root.querySelectorAll('.cam-btn').forEach((el) => {
      const cid = (el as HTMLElement).dataset.cam as CameraButtonId;
      this.camButtons.set(cid, el as HTMLButtonElement);
    });
  }

  private setSidebarCollapsed(collapsed: boolean): void {
    this.sidebarCollapsed = collapsed;
    this.sidebarEl.classList.toggle('collapsed', collapsed);
    this.sidebarBackdropEl.classList.toggle('open', !collapsed);
    this.sidebarToggleBtn.setAttribute('aria-expanded', String(!collapsed));
    const lbl = this.sidebarToggleBtn.querySelector('.toggle-btn-label');
    if (lbl) lbl.textContent = collapsed ? 'Menu' : 'Tutup Menu';
  }

  private switchSection(sec: NavSection): void {
    this.activeSection = sec;
    this.navButtons.forEach((b, k) => b.classList.toggle('active', k === sec));

    if (sec === 'dashboard') {
      this.viewportCardEl.classList.remove('hidden-stage');
      this.kpiStripEl.classList.remove('hidden-strip');
      this.pagePanelEl.classList.add('hidden-page');
      this.scene?.handleResize();
      this.renderKpiStrip(this.latestSnap);
    } else if (sec === 'visualisasi') {
      this.viewportCardEl.classList.remove('hidden-stage');
      this.kpiStripEl.classList.add('hidden-strip');
      this.pagePanelEl.classList.add('hidden-page');
      this.scene?.handleResize();
    } else {
      this.viewportCardEl.classList.add('hidden-stage');
      this.kpiStripEl.classList.add('hidden-strip');
      this.pagePanelEl.classList.remove('hidden-page');
      this.renderPageContent(this.latestSnap);
    }

    if (window.innerWidth <= 900) {
      this.setSidebarCollapsed(true);
    }
  }

  private bindStaticHandlers(): void {
    this.sidebarToggleBtn.addEventListener('click', () => {
      this.setSidebarCollapsed(!this.sidebarCollapsed);
    });
    this.sidebarBackdropEl.addEventListener('click', () => {
      this.setSidebarCollapsed(true);
    });
    this.root.querySelector('#btn-close-sidebar-mobile')?.addEventListener('click', () => {
      this.setSidebarCollapsed(true);
    });

    this.navButtons.forEach((btn, sec) => {
      btn.addEventListener('click', () => this.switchSection(sec));
    });

    this.camButtons.forEach((btn, cid) => {
      btn.addEventListener('click', () => {
        if (cid === 'freecam') {
          this.scene?.toggleFreecam();
          return;
        }
        if (cid === 'k2') {
          this.scene?.toggleK2Mode();
          return;
        }
        this.activeCam = cid === 'reset' ? 'isometrik' : cid;
        this.camButtons.forEach((b, k) => b.classList.toggle('active', k === this.activeCam));
        this.scene?.setCameraPreset(cid);
      });
    });
    (this.root.querySelector('#graphics-quality') as HTMLSelectElement).addEventListener('change', (event) => {
      this.scene?.setGraphicsQuality((event.currentTarget as HTMLSelectElement).value as 'low' | 'normal');
    });

    this.dockToggleEl.addEventListener('click', () => {
      this.dockCollapsed = !this.dockCollapsed;
      this.dockWrapEl.classList.toggle('collapsed', this.dockCollapsed);
      this.dockToggleEl.textContent = this.dockCollapsed ? 'Tampilkan Kontrol' : 'Sembunyikan Kontrol';
    });

    this.playPauseBtn.addEventListener('click', () => {
      const wasPaused = this.latestSnap.paused || !this.latestSnap.running;
      if (wasPaused) this.simulationStarted = true;
      this.store.togglePlayPause();
    });
    (this.root.querySelector('#btn-step') as HTMLButtonElement).addEventListener('click', () => {
      this.simulationStarted = true;
      this.store.stepOnce();
    });
    (this.root.querySelector('#btn-reset') as HTMLButtonElement).addEventListener('click', () =>
      this.openResetConfirmModal()
    );

    this.speedButtons.forEach((btn, sp) => {
      btn.addEventListener('click', () => this.store.setSpeed(sp));
    });

    (this.root.querySelector('#btn-act-masuk') as HTMLButtonElement).addEventListener('click', () =>
      this.openInboundModal(this.getSelectedProductId())
    );
    (this.root.querySelector('#btn-act-restock') as HTMLButtonElement).addEventListener('click', () =>
      this.openStockActionModal('restock', this.getSelectedProductId())
    );
    (this.root.querySelector('#btn-act-keluar') as HTMLButtonElement).addEventListener('click', () =>
      this.switchSection('barang_keluar')
    );
    (this.root.querySelector('#btn-act-exp') as HTMLButtonElement).addEventListener('click', () =>
      this.openStockActionModal('expired', this.getSelectedProductId())
    );
    (this.root.querySelector('#btn-act-rusak') as HTMLButtonElement).addEventListener('click', () =>
      this.openStockActionModal('damaged', this.getSelectedProductId())
    );

    this.modalHostEl.addEventListener('click', (e) => {
      if (e.target === this.modalHostEl) this.closeModal();
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth <= 900 && !this.sidebarCollapsed) {
        this.sidebarBackdropEl.classList.add('open');
      } else if (window.innerWidth > 900) {
        this.sidebarBackdropEl.classList.remove('open');
      }
      this.scene?.handleResize();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!this.modalHostEl.classList.contains('hidden')) {
          this.closeModal();
          return;
        }
        if (window.innerWidth <= 900 && !this.sidebarCollapsed) {
          this.setSidebarCollapsed(true);
          return;
        }
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        this.dockCollapsed = !this.dockCollapsed;
        this.dockWrapEl.classList.toggle('collapsed', this.dockCollapsed);
        this.dockToggleEl.textContent = this.dockCollapsed ? 'Tampilkan Kontrol' : 'Sembunyikan Kontrol';
      } else if (e.key === ' ') {
        e.preventDefault();
        const wasPaused = this.latestSnap.paused || !this.latestSnap.running;
        if (wasPaused) this.simulationStarted = true;
        this.store.togglePlayPause();
      }
    });
  }

  private closeModal(): void {
    this.modalHostEl.classList.add('hidden');
    this.modalHostEl.innerHTML = '';
  }

  private getSelectedProductId(): ProductId | undefined {
    const selectedId = this.latestSnap.selectedId;
    return selectedId && selectedId in FIXTURE_TO_DEFAULT_PRODUCT
      ? FIXTURE_TO_DEFAULT_PRODUCT[selectedId as FixtureId]
      : undefined;
  }

  private showModalFeedback(title: string, message: string, ok: boolean): void {
    this.modalHostEl.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <div class="modal-title">${escapeHtml(title)}</div>
          <button type="button" class="inspector-close" id="feedback-close" aria-label="Tutup">×</button>
        </div>
        <div class="${ok ? 'form-success' : 'form-error'}" role="status">${escapeHtml(message)}</div>
        <div class="modal-actions">
          <button type="button" class="btn-green" id="feedback-done">Selesai</button>
        </div>
      </div>
    `;
    this.modalHostEl.classList.remove('hidden');
    this.modalHostEl.querySelector('#feedback-close')?.addEventListener('click', () => this.closeModal());
    this.modalHostEl.querySelector('#feedback-done')?.addEventListener('click', () => this.closeModal());
  }

  /**
   * 1. MODAL: PENERIMAAN BARANG DARI TRUK
   */
  private openInboundModal(preselectedId?: ProductId): void {
    const snap = this.latestSnap;
    const defaultPid =
      preselectedId && snap.products[preselectedId] ? preselectedId : snap.productIds[0];
    const defaultProd = snap.products[defaultPid];
    const cap = snap.capacity;

    this.modalHostEl.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <div>
            <div class="modal-title">PENERIMAAN BARANG DARI TRUK</div>
            <div class="section-meta">Stok tidak langsung bertambah — truk akan datang &amp; dibongkar K1 satu per satu</div>
          </div>
          <button type="button" class="inspector-close" id="m-close" aria-label="Tutup">×</button>
        </div>

        <div class="modal-cap-note ${cap.full ? 'cap-danger' : cap.nearFull ? 'cap-warn' : ''}">
          Kapasitas gudang: <strong class="mono">${fmtIdNum(cap.usedUnits)} / ${fmtIdNum(cap.maxCapacity)}</strong> unit
          (ruang tersedia: <strong class="mono">${fmtIdNum(cap.availableUnits)}</strong> unit · ${cap.percentUsed.toFixed(1).replace('.', ',')}%)
        </div>

        <form id="form-inbound" class="modal-form">
          <label class="field-group">
            <span>Pilih Produk</span>
            <select id="in-prod" required>
              ${snap.productIds
                .map((id) => {
                  const p = snap.products[id];
                  return `<option value="${id}" ${id === defaultPid ? 'selected' : ''}>${escapeHtml(p.config.nama)} (${escapeHtml(p.config.kategori)} · Gudang: ${p.stokGudang})</option>`;
                })
                .join('')}
            </select>
          </label>

          <div class="field-row-2">
            <label class="field-group">
              <span>Kategori Produk</span>
              <input type="text" id="in-kat" value="${escapeHtml(defaultProd.config.kategori)}" readonly class="readonly-input" />
            </label>
            <label class="field-group">
              <span>Jumlah Barang Diterima (<span id="in-unit">${escapeHtml(defaultProd.config.satuan)}</span>)</span>
              <input type="number" id="in-qty" min="1" max="5000" step="1" value="24" required />
            </label>
          </div>

          <div class="field-row-2">
            <label class="field-group">
              <span>Kondisi Barang</span>
              <select id="in-cond">
                <option value="NORMAL">Normal / Layak (Gudang Stok Normal)</option>
                <option value="RUSAK">Rusak (Gudang Barang Rusak)</option>
                <option value="SALAH_KIRIM">Salah Kirim (Gudang Barang Rusak)</option>
              </select>
            </label>
            <label class="field-group">
              <span>Tanggal Kedaluwarsa</span>
              <input type="date" id="in-exp" value="${defaultProd.config.expiryDate || ''}" />
            </label>
          </div>

          <label class="field-group">
            <span>Keterangan Penerimaan</span>
            <textarea id="in-note" rows="2" placeholder="Contoh: Pengiriman rutin pemasok / kardus penyok di sudut"></textarea>
          </label>

          <div id="in-error" class="form-error hidden"></div>
          <label id="in-override-wrap" class="param-check hidden" style="margin-top:2px">
            <input type="checkbox" id="in-override" />
            <span>Konfirmasi tetap terima &amp; sesuaikan kapasitas gudang otomatis</span>
          </label>

          <div class="modal-actions">
            <button type="button" class="btn-secondary" id="in-add-rack">+ Tambah Rak (+500 unit)</button>
            <div style="display:flex;gap:8px">
              <button type="button" class="btn-secondary" id="m-cancel">Batal</button>
              <button type="submit" class="btn-green">Konfirmasi Penerimaan</button>
            </div>
          </div>
        </form>
      </div>
    `;
    this.modalHostEl.classList.remove('hidden');

    const prodSel = this.modalHostEl.querySelector('#in-prod') as HTMLSelectElement;
    const katInput = this.modalHostEl.querySelector('#in-kat') as HTMLInputElement;
    const unitSpan = this.modalHostEl.querySelector('#in-unit') as HTMLElement;
    const expInput = this.modalHostEl.querySelector('#in-exp') as HTMLInputElement;
    const errBox = this.modalHostEl.querySelector('#in-error') as HTMLElement;
    const overrideWrap = this.modalHostEl.querySelector('#in-override-wrap') as HTMLElement;
    const overrideChk = this.modalHostEl.querySelector('#in-override') as HTMLInputElement;

    prodSel.addEventListener('change', () => {
      const p = this.latestSnap.products[prodSel.value];
      if (!p) return;
      katInput.value = p.config.kategori;
      unitSpan.textContent = p.config.satuan;
      expInput.value = p.config.expiryDate || '';
      errBox.classList.add('hidden');
      overrideWrap.classList.add('hidden');
    });

    this.modalHostEl.querySelector('#m-close')?.addEventListener('click', () => this.closeModal());
    this.modalHostEl.querySelector('#m-cancel')?.addEventListener('click', () => this.closeModal());
    this.modalHostEl.querySelector('#in-add-rack')?.addEventListener('click', () => {
      this.store.addWarehouseRack();
      this.openInboundModal(prodSel.value);
    });

    (this.modalHostEl.querySelector('#form-inbound') as HTMLFormElement).addEventListener('submit', (e) => {
      e.preventDefault();
      const qtyVal = Number((this.modalHostEl.querySelector('#in-qty') as HTMLInputElement).value);
      const condVal = (this.modalHostEl.querySelector('#in-cond') as HTMLSelectElement).value as ReceiptCondition;
      const noteVal = (this.modalHostEl.querySelector('#in-note') as HTMLTextAreaElement).value;

      const res = this.store.scheduleShipmentFromForm({
        productId: prodSel.value,
        qty: qtyVal,
        condition: condVal,
        expiryDate: expInput.value || undefined,
        note: noteVal,
        forceOverrideCapacity: overrideChk.checked,
      });

      if (!res.ok) {
        errBox.textContent = res.error || 'Gagal menjadwalkan penerimaan.';
        errBox.classList.remove('hidden');
        if (res.requiresConfirmation) overrideWrap.classList.remove('hidden');
        return;
      }

      this.closeModal();
      if (this.activeSection !== 'dashboard' && this.activeSection !== 'visualisasi') {
        this.switchSection('dashboard');
      }
      this.updateTruckBadge();
      const order = res.order!;
      const receivedProduct = this.latestSnap.products[order.productId];
      this.showModalFeedback(
        'Penerimaan Dijadwalkan',
        `${order.totalQty} ${receivedProduct?.config.satuan ?? 'unit'} ${order.productName} masuk antrean truk. Stok gudang diperbarui setelah truk tiba dan proses bongkar K1 selesai${this.latestSnap.paused ? '; tekan Mulai Simulasi agar proses berjalan' : ''}.`,
        true
      );
    });
  }

  private openStockActionModal(
    action: 'restock' | 'expired' | 'damaged',
    preselectedId?: ProductId
  ): void {
    const snap = this.latestSnap;
    const initialId = preselectedId && snap.products[preselectedId] ? preselectedId : snap.productIds[0];
    const initialProduct = snap.products[initialId];
    const initialLocation: StockLocation =
      action !== 'restock' && initialProduct.stokEtalase === 0 ? 'gudang' : 'etalase';
    const title =
      action === 'restock' ? 'Restock Gudang ke Etalase' : action === 'expired' ? 'Catat Barang Kedaluwarsa' : 'Catat Barang Rusak';
    const getAvailable = (productId: ProductId, location: StockLocation): number => {
      const product = this.latestSnap.products[productId];
      if (!product) return 0;
      if (action === 'restock') {
        return Math.min(product.stokGudang, Math.max(0, product.config.maxEtalase - product.stokEtalase));
      }
      return location === 'gudang' ? product.stokGudang : product.stokEtalase;
    };

    this.modalHostEl.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <div>
            <div class="modal-title">${title}</div>
            <div class="section-meta">${
              action === 'restock'
                ? 'Perpindahan internal; total persediaan tetap.'
                : 'Pilih lokasi stok asal. Barang tidak layak dikeluarkan dari stok normal.'
            }</div>
          </div>
          <button type="button" class="inspector-close" id="m-close" aria-label="Tutup">×</button>
        </div>
        <form id="stock-action-form" class="modal-form">
          <label class="field-group">
            <span>Pilih Produk</span>
            <select id="stock-action-product" required>
              ${snap.productIds
                .map((id) => {
                  const product = snap.products[id];
                  return `<option value="${escapeHtml(id)}" ${id === initialId ? 'selected' : ''}>${escapeHtml(product.config.nama)} · Gudang ${product.stokGudang} · Etalase ${product.stokEtalase}</option>`;
                })
                .join('')}
            </select>
          </label>
          ${
            action === 'restock'
              ? '<div class="modal-cap-note">Sumber: Gudang Stok Normal · Tujuan: Etalase Normal</div>'
              : `<label class="field-group">
                  <span>Lokasi Stok Asal</span>
                  <select id="stock-action-location">
                    <option value="etalase" ${initialLocation === 'etalase' ? 'selected' : ''}>Etalase Normal</option>
                    <option value="gudang" ${initialLocation === 'gudang' ? 'selected' : ''}>Gudang Stok Normal</option>
                  </select>
                </label>`
          }
          <label class="field-group">
            <span>Jumlah (<span id="stock-action-unit">${escapeHtml(initialProduct.config.satuan)}</span>)</span>
            <input type="number" id="stock-action-qty" min="1" step="1" value="${action === 'restock' ? Math.max(1, Math.min(snap.params.defaultRestockQty, getAvailable(initialId, 'gudang'))) : 1}" required />
          </label>
          <div id="stock-action-preview" class="modal-cap-note mono"></div>
          <div id="stock-action-feedback" class="form-error hidden" role="alert"></div>
          <div class="modal-actions">
            <button type="button" class="btn-secondary" id="m-cancel">Batal</button>
            <button type="submit" class="btn-green">Konfirmasi</button>
          </div>
        </form>
      </div>
    `;
    this.modalHostEl.classList.remove('hidden');

    const productSelect = this.modalHostEl.querySelector('#stock-action-product') as HTMLSelectElement;
    const locationSelect = this.modalHostEl.querySelector('#stock-action-location') as HTMLSelectElement | null;
    const quantityInput = this.modalHostEl.querySelector('#stock-action-qty') as HTMLInputElement;
    const unitLabel = this.modalHostEl.querySelector('#stock-action-unit') as HTMLElement;
    const preview = this.modalHostEl.querySelector('#stock-action-preview') as HTMLElement;
    const feedback = this.modalHostEl.querySelector('#stock-action-feedback') as HTMLElement;
    const form = this.modalHostEl.querySelector('#stock-action-form') as HTMLFormElement;

    const updatePreview = (): void => {
      const product = this.latestSnap.products[productSelect.value];
      if (!product) return;
      const location = (locationSelect?.value || 'gudang') as StockLocation;
      const available = getAvailable(productSelect.value, location);
      const qty = Number(quantityInput.value);
      const valid = Number.isSafeInteger(qty) && qty > 0 && qty <= available;
      quantityInput.max = String(available);
      unitLabel.textContent = product.config.satuan;
      preview.className = `modal-cap-note mono ${valid ? '' : 'cap-danger'}`;
      if (action === 'restock') {
        preview.textContent = `Gudang ${product.stokGudang} → ${product.stokGudang - (valid ? qty : 0)} · Etalase ${product.stokEtalase} → ${product.stokEtalase + (valid ? qty : 0)} · Total ${product.stokNormal} (tetap)`;
      } else {
        const sourceStock = location === 'gudang' ? product.stokGudang : product.stokEtalase;
        preview.textContent = `${location === 'gudang' ? 'Gudang' : 'Etalase'} ${sourceStock} → ${sourceStock - (valid ? qty : 0)} · ${action === 'expired' ? 'Kedaluwarsa' : 'Rusak'} +${valid ? qty : 0} · Stok layak ${product.stokNormal - (valid ? qty : 0)}`;
      }
      feedback.classList.add('hidden');
    };

    this.modalHostEl.querySelector('#m-close')?.addEventListener('click', () => this.closeModal());
    this.modalHostEl.querySelector('#m-cancel')?.addEventListener('click', () => this.closeModal());
    productSelect.addEventListener('change', updatePreview);
    locationSelect?.addEventListener('change', updatePreview);
    quantityInput.addEventListener('input', updatePreview);
    quantityInput.addEventListener('invalid', () => {
      const product = this.latestSnap.products[productSelect.value];
      const location = (locationSelect?.value || 'gudang') as StockLocation;
      const qty = Number(quantityInput.value);
      let message = 'Jumlah harus berupa bilangan bulat lebih dari 0.';
      if (product && Number.isSafeInteger(qty) && qty > 0) {
        if (action === 'restock' && qty > product.stokGudang) {
          message = `Stok gudang ${product.config.nama} tidak cukup. Tersedia ${product.stokGudang} ${product.config.satuan}.`;
        } else if (action === 'restock' && qty > product.config.maxEtalase - product.stokEtalase) {
          const room = Math.max(0, product.config.maxEtalase - product.stokEtalase);
          message = `Kapasitas etalase ${product.config.nama} tidak cukup. Ruang tersedia ${room} ${product.config.satuan}.`;
        } else if (action !== 'restock' && qty > getAvailable(productSelect.value, location)) {
          message = `Stok ${location} ${product.config.nama} tidak cukup.`;
        }
      }
      feedback.textContent = message;
      feedback.classList.remove('hidden');
    });
    updatePreview();

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const productId = productSelect.value;
      const qty = Number(quantityInput.value);
      const location = (locationSelect?.value || 'gudang') as StockLocation;
      const result =
        action === 'restock'
          ? this.store.triggerRestock(productId, qty)
          : action === 'expired'
            ? this.store.triggerKedaluwarsa(productId, qty, location)
            : this.store.triggerRusak(productId, qty, location);

      if (!result.ok) {
        feedback.textContent = result.error || 'Aksi persediaan ditolak.';
        feedback.classList.remove('hidden');
        return;
      }

      const updated = this.latestSnap.products[productId];
      const message =
        action === 'restock'
          ? `${result.qty} ${updated.config.satuan} ${updated.config.nama} dipindahkan. Gudang ${updated.stokGudang}, etalase ${updated.stokEtalase}, total layak ${updated.stokNormal}.`
          : `${result.qty} ${updated.config.satuan} ${updated.config.nama} dari ${location === 'gudang' ? 'Gudang' : 'Etalase'} berhasil dicatat sebagai ${action === 'expired' ? 'kedaluwarsa' : 'rusak'}. Stok layak ${updated.stokNormal}; data dan riwayat telah diperbarui.`;
      this.showModalFeedback('Aksi Persediaan Berhasil', message, true);
    });
  }

  /**
   * 2. MODAL: + TAMBAH PRODUK BARU
   */
  private openAddProductModal(returnToInbound = false): void {
    const snap = this.latestSnap;
    this.modalHostEl.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <div>
            <div class="modal-title">+ Tambah Produk Baru</div>
            <div class="section-meta">Produk langsung terhubung ke katalog, gudang, truk penerimaan, restock, dan kasir</div>
          </div>
          <button type="button" class="inspector-close" id="m-close" aria-label="Tutup">×</button>
        </div>

        <form id="form-add-prod" class="modal-form">
          <div class="field-row-2">
            <label class="field-group">
              <span>Nama Produk</span>
              <input type="text" id="np-nama" placeholder="Contoh: Minyak Goreng" required />
            </label>
            <label class="field-group">
              <span>Satuan Barang</span>
              <input type="text" id="np-satuan" value="pcs" placeholder="botol / pack / pcs" required />
            </label>
          </div>

          <div class="field-row-2">
            <label class="field-group">
              <span>Pilih Kategori</span>
              <select id="np-kat-sel">
                ${snap.categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
                <option value="__NEW__">+ Tambah Kategori Baru...</option>
              </select>
            </label>
            <label class="field-group hidden" id="np-kat-custom-wrap">
              <span>Nama Kategori Baru</span>
              <input type="text" id="np-kat-custom" placeholder="Contoh: Bumbu Dapur" />
            </label>
          </div>

          <div class="field-row-3">
            <label class="field-group">
              <span>Stok Awal Gudang</span>
              <input type="number" id="np-awal" min="0" value="30" required />
            </label>
            <label class="field-group">
              <span>Stok Minimum</span>
              <input type="number" id="np-min" min="1" value="10" required />
            </label>
            <label class="field-group">
              <span>Kapasitas Simpan</span>
              <input type="number" id="np-kap" min="10" value="120" required />
            </label>
          </div>

          <label class="field-group">
            <span>Tanggal Kedaluwarsa Batch Awal (opsional)</span>
            <input type="date" id="np-exp" />
          </label>
          <div class="section-meta">Tanggal ini menjadi batas umur batch dalam hari simulasi; masa simpan menjadi cadangan bila tanggal tidak diisi.</div>

          <div class="field-row-3">
          <label class="field-group">
            <span>Masa Simpan (hari simulasi)</span>
            <input type="number" id="np-shelf-life" min="1" max="3650" value="365" required />
          </label>
          <label class="field-group">
            <span>Batas Hampir Expired (hari)</span>
            <input type="number" id="np-near-expiry" min="0" max="3650" value="30" required />
          </label>
          <label class="field-group">
            <span>Bisa diretur?</span>
            <select id="np-can-return">
              <option value="true" selected>Bisa diretur</option>
              <option value="false">Tidak bisa diretur</option>
            </select>
          </label>
          </div>

          <label class="field-group">
            <span>Deskripsi Produk</span>
            <textarea id="np-desc" rows="2" placeholder="Deskripsi singkat penyimpanan atau karakteristik produk"></textarea>
          </label>

          <div id="np-error" class="form-error hidden"></div>

          <div class="modal-actions" style="justify-content:flex-end">
            <button type="button" class="btn-secondary" id="m-cancel">Batal</button>
            <button type="submit" class="btn-green">Simpan Produk</button>
          </div>
        </form>
      </div>
    `;
    this.modalHostEl.classList.remove('hidden');

    const katSel = this.modalHostEl.querySelector('#np-kat-sel') as HTMLSelectElement;
    const katCustomWrap = this.modalHostEl.querySelector('#np-kat-custom-wrap') as HTMLElement;
    const katCustomInput = this.modalHostEl.querySelector('#np-kat-custom') as HTMLInputElement;
    const canReturnSelect = this.modalHostEl.querySelector('#np-can-return') as HTMLSelectElement;
    const errBox = this.modalHostEl.querySelector('#np-error') as HTMLElement;
    let returnabilityChanged = false;

    katSel.addEventListener('change', () => {
      katCustomWrap.classList.toggle('hidden', katSel.value !== '__NEW__');
      if (!returnabilityChanged) {
        canReturnSelect.value = ['Makanan', 'Minuman'].includes(katSel.value) ? 'true' : 'false';
      }
    });
    canReturnSelect.addEventListener('change', () => {
      returnabilityChanged = true;
    });

    this.modalHostEl.querySelector('#m-close')?.addEventListener('click', () => this.closeModal());
    this.modalHostEl.querySelector('#m-cancel')?.addEventListener('click', () => this.closeModal());

    (this.modalHostEl.querySelector('#form-add-prod') as HTMLFormElement).addEventListener('submit', (e) => {
      e.preventDefault();
      const kategori = katSel.value === '__NEW__' ? katCustomInput.value.trim() : katSel.value;
      if (!kategori) {
        errBox.textContent = 'Mohon isi nama kategori baru.';
        errBox.classList.remove('hidden');
        return;
      }

      const res = this.store.addProduct({
        nama: (this.modalHostEl.querySelector('#np-nama') as HTMLInputElement).value,
        kategori,
        satuan: (this.modalHostEl.querySelector('#np-satuan') as HTMLInputElement).value,
        stokAwal: Number((this.modalHostEl.querySelector('#np-awal') as HTMLInputElement).value),
        stokMinimum: Number((this.modalHostEl.querySelector('#np-min') as HTMLInputElement).value),
        kapasitasPenyimpanan: Number((this.modalHostEl.querySelector('#np-kap') as HTMLInputElement).value),
        expiryDate: (this.modalHostEl.querySelector('#np-exp') as HTMLInputElement).value || undefined,
        shelfLifeDays: Number((this.modalHostEl.querySelector('#np-shelf-life') as HTMLInputElement).value),
        nearExpiryDays: Number((this.modalHostEl.querySelector('#np-near-expiry') as HTMLInputElement).value),
        canReturn: (this.modalHostEl.querySelector('#np-can-return') as HTMLSelectElement).value === 'true',
        deskripsi: (this.modalHostEl.querySelector('#np-desc') as HTMLTextAreaElement).value,
      });

      if (!res.ok) {
        errBox.textContent = res.error || 'Gagal menambahkan produk.';
        errBox.classList.remove('hidden');
        return;
      }

      const added = res.product!;
      this.productFeedback = {
        ok: true,
        msg: `Produk "${added.config.nama}" (${added.config.kategori}) berhasil ditambahkan dengan stok awal gudang ${added.stokGudang} ${added.config.satuan}.`,
      };
      this.closeModal();
      if (returnToInbound) {
        this.openInboundModal(added.config.id);
      } else {
        this.inventoryCategory = 'ALL';
        this.inventorySearch = '';
        this.switchSection('persediaan');
      }
    });
  }

  /**
   * 3. MODAL: KONFIRMASI RESET DATA SIMULASI
   */
  private openResetConfirmModal(): void {
    this.modalHostEl.innerHTML = `
      <div class="modal-card" style="max-width:440px">
        <div class="modal-head">
          <div class="modal-title">Reset Data Simulasi?</div>
          <button type="button" class="inspector-close" id="m-close" aria-label="Tutup">×</button>
        </div>
        <p class="section-meta" style="margin:8px 0 16px">
          Seluruh data tersimpan di browser (produk tambahan, stok, kapasitas rak tambahan, riwayat barang masuk, restock, barang keluar, kedaluwarsa, dan rusak) akan dikembalikan ke nilai awal simulasi.
        </p>
        <div class="modal-actions" style="justify-content:flex-end">
          <button type="button" class="btn-secondary" id="m-cancel">Batal</button>
          <button type="button" class="btn-danger" id="m-confirm-reset">Ya, Reset Semua Data</button>
        </div>
      </div>
    `;
    this.modalHostEl.classList.remove('hidden');
    this.modalHostEl.querySelector('#m-close')?.addEventListener('click', () => this.closeModal());
    this.modalHostEl.querySelector('#m-cancel')?.addEventListener('click', () => this.closeModal());
    this.modalHostEl.querySelector('#m-confirm-reset')?.addEventListener('click', () => {
      this.outboundFeedback = null;
      this.capacityFeedback = null;
      this.productFeedback = null;
      this.simulationStarted = false;
      this.activeCam = 'isometrik';
      this.camButtons.forEach((b, k) => b.classList.toggle('active', k === 'isometrik'));
      this.store.reset();
      this.scene?.resetVisuals();
      this.updateTruckBadge();
      this.closeModal();
      if (this.activeSection === 'dashboard') {
        this.renderKpiStrip(this.latestSnap);
      } else if (this.isPageMode()) {
        this.renderPageContent(this.latestSnap);
      }
    });
  }

  private updateHeaderAndDock(snap: SimulationSnapshot): void {
    const isStopped = snap.paused || !snap.running;
    const statusLabel = isStopped
      ? this.simulationStarted || snap.tick > 0
        ? 'Dijeda'
        : 'Siap Dimulai'
      : 'Berjalan';
    this.headerStatusEl.innerHTML = `${escapeHtml(snap.waktuLabel)}<span class="status-period"> · ${escapeHtml(snap.periode)}</span> · ${statusLabel}`;
    this.playPauseBtn.textContent = isStopped ? 'Mulai' : 'Pause';
    this.playPauseBtn.classList.toggle('is-play', isStopped);
    this.playPauseBtn.classList.toggle('is-pause', !isStopped);
    this.playPauseBtn.setAttribute('aria-pressed', String(!isStopped));
    this.speedButtons.forEach((btn, sp) => {
      btn.classList.toggle('active', Math.abs(sp - snap.speed) < 0.01);
    });

    if (snap.shortageAlerts.length > 0) {
      const first = snap.shortageAlerts[0];
      const extra = snap.shortageAlerts.length > 1 ? ` (+${snap.shortageAlerts.length - 1} produk lain)` : '';
      this.viewportAlertEl.textContent = `${first.message}${extra}`;
      this.viewportAlertEl.classList.remove('hidden');
    } else {
      this.viewportAlertEl.classList.add('hidden');
    }

    this.updateTruckBadge();
  }

  private getTruckBadgeClass(truck: TruckStatusSnapshot): string {
    if (
      truck.state === 'TRUCK_PARKED' ||
      truck.state === 'DOOR_OPENING' ||
      truck.state === 'READY_TO_UNLOAD'
    ) {
      return 'arrived';
    }
    if (truck.state === 'UNLOADING') return 'unloading';
    if (truck.state === 'UNLOADING_COMPLETED') return 'completed';
    if (truck.state === 'TRUCK_ARRIVING') return 'moving';
    return '';
  }

  private updateTruckBadge(): void {
    if (!this.scene || !this.truckBadgeEl) return;
    const truck = this.scene.getTruckSnapshot();
    const cls = this.getTruckBadgeClass(truck);
    this.truckBadgeEl.className = `truck-status-badge ${cls}`.trim();
    const crateInfo =
      truck.totalCrates > 0
        ? `Kardus: ${truck.cratesInTruck}/${truck.totalCrates} (${truck.currentProductName})`
        : truck.queuedShipments > 0
          ? `Antrean: ${truck.queuedShipments} pengiriman`
          : 'Area bongkar kosong';
    const queueExtra =
      truck.totalCrates > 0 && truck.queuedShipments > 0 ? ` · +${truck.queuedShipments} antre` : '';
    this.truckBadgeEl.innerHTML = `
      <span class="truck-badge-title">${truck.label}</span>
      <span class="truck-badge-meta mono">${truck.state} · ${crateInfo}${queueExtra}</span>
    `;
  }

  private renderOverlayLabels(callouts: ProjectedLabel[], zoneLabels: ProjectedLabel[]): void {
    const parts: string[] = [];
    for (const z of zoneLabels) {
      parts.push(
        `<div class="zone-label-3d" style="left:${z.x.toFixed(1)}px;top:${z.y.toFixed(1)}px;background:${z.color};opacity:${z.opacity.toFixed(2)}">${z.text}</div>`
      );
    }
    for (const c of callouts) {
      parts.push(
        `<div class="event-callout-3d" style="left:${c.x.toFixed(1)}px;top:${c.y.toFixed(1)}px;background:${c.color};opacity:${c.opacity.toFixed(2)}">${c.text}</div>`
      );
    }
    this.overlayLayerEl.innerHTML = parts.join('');
  }

  private renderKpiStrip(snap: SimulationSnapshot): void {
    const agg = snap.aggregate;
    const cap = snap.capacity;
    const staffList = this.scene?.getStaffSnapshots() ?? [];

    const teamSummary = TEAM_META.map((tm) => {
      const member = staffList.find((s) => s.tim === tm.id);
      const statusText = member ? member.status : 'Menunggu tugas';
      return `
        <button type="button" class="team-chip" data-open-staff="1">
          <span class="team-chip-head">
            <span class="team-dot" style="background:${tm.color}"></span>
            <span class="team-name">${tm.label}</span>
          </span>
          <span class="team-count mono">${statusText}</span>
        </button>
      `;
    }).join('');

    this.kpiStripEl.innerHTML = `
      <div class="kpi-row-6">
        <div class="kpi-card">
          <div class="kpi-label">Jenis / Stok Normal</div>
          <div class="kpi-value val-green">${agg.stokNormal}</div>
          <div class="kpi-sub">${agg.totalJenisProduk} jenis produk</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Stok Gudang</div>
          <div class="kpi-value val-green">${agg.stokGudang}</div>
          <div class="kpi-sub">Tersedia: ${fmtIdNum(cap.availableUnits)} unit</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Stok Etalase</div>
          <div class="kpi-value ${agg.produkHabis > 0 ? 'val-danger' : 'val-green'}">${agg.stokEtalase}</div>
          <div class="kpi-sub">${agg.produkHabis > 0 ? `${agg.produkHabis} habis` : `${agg.produkMenipis} menipis`}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Kedaluwarsa</div>
          <div class="kpi-value val-expired">${agg.stokKedaluwarsa}</div>
          <div class="kpi-sub">Area ${cap.expiredUsed}/${cap.expiredCapacity} · Antrean ${cap.expiredQueued}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Rusak / Salah Kirim</div>
          <div class="kpi-value val-damaged">${agg.stokRusak}</div>
          <div class="kpi-sub">Gudang ungu (${cap.damagedUsed}/${cap.damagedCapacity})</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Tempat Sampah</div>
          <div class="kpi-value val-danger">${agg.stokTempatSampah}</div>
          <div class="kpi-sub">${cap.wasteTruckCallActive ? 'Truk Sampah dipanggil' : 'Menunggu pengangkutan'}</div>
        </div>
      </div>

      <div class="kpi-row-4">
        <div class="kpi-card compact">
          <span class="kpi-label">Total Barang Masuk</span>
          <span class="kpi-value val-inbound">${agg.totalMasukLayak}</span>
        </div>
        <div class="kpi-card compact">
          <span class="kpi-label">Barang Keluar (Kasir)</span>
          <span class="kpi-value val-sales">${agg.totalKeluar}</span>
        </div>
        <div class="kpi-card compact">
          <span class="kpi-label">Total Direstock</span>
          <span class="kpi-value val-green">${agg.totalRestock}</span>
        </div>
        <div class="kpi-card compact">
          <span class="kpi-label">Kapasitas Gudang</span>
          <span class="kpi-value ${cap.full ? 'val-danger' : cap.nearFull ? 'val-warning' : 'val-green'}">${cap.percentUsed.toFixed(1).replace('.', ',')}%</span>
        </div>
      </div>

      <div class="team-strip" aria-label="Ringkasan Aktivitas 6 Karyawan">
        ${teamSummary}
      </div>
    `;

    this.kpiStripEl.querySelectorAll('[data-open-staff]').forEach((btn) => {
      btn.addEventListener('click', () => this.switchSection('karyawan'));
    });
  }

  private renderInspector(snap: SimulationSnapshot): void {
    const id = snap.selectedId;
    if (!id) {
      this.inspectorEl.classList.add('hidden');
      return;
    }

    this.inspectorEl.classList.remove('hidden');

    if (id === 'delivery_truck') {
      const truck = this.scene?.getTruckSnapshot();
      const stateLabel = truck?.label ?? 'Menunggu truk';
      this.inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div>
            <div class="inspector-title">Truk Pemasok HVR Logistics</div>
            <div class="section-meta">${stateLabel}</div>
          </div>
          <button type="button" class="inspector-close" id="ins-close" aria-label="Tutup">×</button>
        </div>
        <div class="section-meta">Status: <strong class="mono">${truck?.state ?? 'WAITING_FOR_TRUCK'}</strong> · Muatan: <strong>${truck?.currentProductName ?? '-'}</strong></div>
        <div class="inspector-stats">
          <div class="inspector-stat">
            <div class="kpi-label">Kardus di Truk</div>
            <div class="mono val-inbound" style="font-size:15px;font-weight:700">${truck?.cratesInTruck ?? 0}/${truck?.totalCrates ?? 0}</div>
          </div>
          <div class="inspector-stat">
            <div class="kpi-label">Selesai Turun</div>
            <div class="mono val-green" style="font-size:15px;font-weight:700">${truck?.cratesDelivered ?? 0}</div>
          </div>
          <div class="inspector-stat">
            <div class="kpi-label">Masuk Layak</div>
            <div class="mono val-inbound" style="font-size:15px;font-weight:700">${snap.aggregate.totalMasukLayak}</div>
          </div>
          <div class="inspector-stat">
            <div class="kpi-label">Antrean Truk</div>
            <div class="mono" style="font-size:15px;font-weight:700">${truck?.queuedShipments ?? 0}</div>
          </div>
        </div>
        <button type="button" class="ctrl-btn act-masuk" id="ins-truck-send" style="width:100%">+ Form Penerimaan Barang</button>
      `;
      this.inspectorEl.querySelector('#ins-close')?.addEventListener('click', () => this.store.selectObject(null));
      this.inspectorEl.querySelector('#ins-truck-send')?.addEventListener('click', () => this.openInboundModal());
      return;
    }

    if (id === 'expired_delivery_truck') {
      const truck = this.scene?.getExpiredTruckSnapshot();
      this.inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div>
            <div class="inspector-title">Truk Retur</div>
            <div class="section-meta">${truck?.label ?? 'Menunggu panggilan'}</div>
          </div>
          <button type="button" class="inspector-close" id="ins-close" aria-label="Tutup">×</button>
        </div>
        <div class="section-meta">Status: <strong class="mono">${truck?.state ?? 'WAITING'}</strong></div>
        <div class="inspector-stats">
          <div class="inspector-stat">
            <div class="kpi-label">Retur termuat</div>
            <div class="mono val-green" style="font-size:15px;font-weight:700">${truck?.returnQty ?? 0} unit</div>
          </div>
        </div>
      `;
      this.inspectorEl.querySelector('#ins-close')?.addEventListener('click', () => this.store.selectObject(null));
      return;
    }

    if (id === 'waste_truck') {
      const truck = this.scene?.getWasteTruckSnapshot();
      this.inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div>
            <div class="inspector-title">Truk Sampah</div>
            <div class="section-meta">${truck?.label ?? 'Menunggu'}</div>
          </div>
          <button type="button" class="inspector-close" id="ins-close" aria-label="Tutup">×</button>
        </div>
        <div class="section-meta">Status: <strong class="mono">${truck?.state ?? 'WAITING'}</strong></div>
        <div class="inspector-stats">
          <div class="inspector-stat">
            <div class="kpi-label">Muatan terakhir</div>
            <div class="mono val-green" style="font-size:15px;font-weight:700">${truck?.loadQty ?? 0} unit</div>
          </div>
          <div class="inspector-stat">
            <div class="kpi-label">Stok tempat sampah</div>
            <div class="mono val-danger" style="font-size:15px;font-weight:700">${snap.aggregate.stokTempatSampah} unit</div>
          </div>
        </div>
      `;
      this.inspectorEl.querySelector('#ins-close')?.addEventListener('click', () => this.store.selectObject(null));
      return;
    }

    if (id in FIXTURE_LABELS) {
      const fid = id as FixtureId;
      const mapped = snap.productIds.map((pid) => snap.products[pid]).filter((p) => p && p.config.fixtureId === fid);
      this.inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div>
            <div class="inspector-title">${FIXTURE_LABELS[fid]}</div>
            <div class="section-meta">${mapped.length} produk terdaftar pada rak ini</div>
          </div>
          <button type="button" class="inspector-close" id="ins-close" aria-label="Tutup">×</button>
        </div>
        <div class="ins-prod-list">
          ${mapped
            .map((p) => {
              const stCls =
                p.statusEtalase === 'HABIS' ? 'val-danger' : p.statusEtalase === 'MENIPIS' ? 'val-warning' : 'val-green';
              return `
                <div class="ins-prod-row">
                  <div style="min-width:0">
                    <div style="font-size:12px;font-weight:700">${escapeHtml(p.config.nama)}</div>
                    <div class="mono" style="font-size:10.5px;color:var(--text-muted)">
                      Gdg: <strong>${p.stokGudang}</strong> · Etl: <strong class="${stCls}">${p.stokEtalase}</strong> · Klr: <strong>${p.totalKeluar}</strong>
                    </div>
                  </div>
                  <div style="display:flex;gap:4px;flex-shrink:0">
                    <button type="button" class="mini-btn" data-ins-in="${p.config.id}">+In</button>
                    <button type="button" class="mini-btn" data-ins-rs="${p.config.id}">Restock</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
      this.inspectorEl.querySelector('#ins-close')?.addEventListener('click', () => this.store.selectObject(null));
      this.inspectorEl.querySelectorAll('[data-ins-in]').forEach((b) =>
        b.addEventListener('click', () => this.openInboundModal((b as HTMLElement).dataset.insIn!))
      );
      this.inspectorEl.querySelectorAll('[data-ins-rs]').forEach((b) =>
        b.addEventListener('click', () => this.openStockActionModal('restock', (b as HTMLElement).dataset.insRs!))
      );
      return;
    }

    if (id in ZONE_CATALOG) {
      const z = ZONE_CATALOG[id as ZoneId];
      let val = `${snap.aggregate.stokGudang} / ${snap.capacity.maxCapacity} unit`;
      if (z.id === 'receiving_dock') val = `${snap.aggregate.totalMasukLayak} unit`;
      else if (z.id === 'staging_restock') val = `${snap.aggregate.totalRestock} unit`;
      else if (z.id === 'damaged_zone') val = `${snap.aggregate.stokRusak} / ${snap.capacity.damagedCapacity} unit`;
      else if (z.id === 'expired_zone') val = `${snap.aggregate.stokKedaluwarsa} / ${snap.capacity.expiredCapacity} unit`;
      else if (z.id === 'expired_loading_dock') {
        const truck = this.scene?.getExpiredTruckSnapshot();
        val = `Retur ${truck?.returnQty ?? 0} · ${truck?.label ?? 'Menunggu panggilan'}`;
      } else if (z.id === 'destruction_container') {
        val = `${snap.aggregate.stokTempatSampah} unit menunggu diangkut`;
      }
      else if (z.id === 'staff_corridor')
        val = `${snap.aggregate.totalRestock + snap.aggregate.stokRusak + snap.aggregate.stokKedaluwarsa} unit`;

      this.inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div>
            <div class="inspector-title">${z.nama}</div>
            <div class="section-meta">Zona Operasional Gudang</div>
          </div>
          <button type="button" class="inspector-close" id="ins-close" aria-label="Tutup">×</button>
        </div>
        <div class="section-meta">${z.deskripsi}</div>
        <div class="inspector-stats" style="grid-template-columns:1fr">
          <div class="inspector-stat">
            <div class="kpi-label">${z.metricLabel}</div>
            <div class="mono" style="font-size:17px;font-weight:700;color:${z.warna}">${val}</div>
          </div>
        </div>
        ${z.id === 'warehouse_storage' ? `<button type="button" class="ctrl-btn act-restock" id="ins-add-rack" style="width:100%">+ Tambah Rak (+500 unit)</button>` : ''}
      `;
      this.inspectorEl.querySelector('#ins-close')?.addEventListener('click', () => this.store.selectObject(null));
      this.inspectorEl.querySelector('#ins-add-rack')?.addEventListener('click', () => this.store.addWarehouseRack());
    }
  }

  private statusBadgeClass(st: StaffStatusSnapshot['status']): string {
    if (st === 'Menunggu' || st === 'Petugas kasir belum tersedia') return 'st-wait';
    if (st === 'Menunggu truk') return 'st-wait';
    if (st === 'Membawa barang') return 'st-carry';
    if (st === 'Memeriksa produk') return 'st-check';
    if (st === 'Merusak kemasan') return 'st-check';
    if (st === 'Memuat barang') return 'st-done';
    if (st === 'Sedang bekerja') return 'st-work';
    if (st === 'Menyelesaikan tugas') return 'st-done';
    return '';
  }

  private renderPageContent(snap: SimulationSnapshot): void {
    const agg = snap.aggregate;
    const cap = snap.capacity;

    if (this.activeSection === 'karyawan') {
      const list = this.scene?.getStaffSnapshots() ?? [];
      this.pagePanelEl.innerHTML = `
        <div class="page-header">
          <div>
            <div class="page-title">Aktivitas 6 Karyawan</div>
            <div class="page-sub">K1 Penerimaan Barang · K2 Restock Rak · K3 Pemeriksaan Kedaluwarsa &amp; Rusak · K5 Retur · K6 Pembuangan · K4 Kasir</div>
          </div>
        </div>
        <div class="staff-grid">
          ${list
            .map(
              (s) => `
                <article class="staff-card">
                  <div class="staff-card-top">
                    <div style="display:flex;align-items:center;gap:9px;min-width:0">
                      <span class="staff-code" style="background:${s.warna}">${s.kode}</span>
                      <div style="min-width:0">
                        <div style="font-size:13.5px;font-weight:700">${s.nama}</div>
                        <div class="section-meta" style="color:${s.warna};font-weight:600">${s.timLabel}</div>
                      </div>
                    </div>
                    <span class="staff-status-tag ${this.statusBadgeClass(s.status)}">${s.status}</span>
                  </div>
                  <div class="section-meta"><strong>Tugas:</strong> ${s.peran}</div>
                  <div class="section-meta"><strong>Aktivitas:</strong> ${escapeHtml(s.aktivitas)}</div>
                  <div class="section-meta"><strong>Lokasi:</strong> ${escapeHtml(s.lokasi)}</div>
                </article>
              `
            )
            .join('')}
        </div>
      `;
      return;
    }

    if (this.activeSection === 'persediaan') {
      const filteredIds = snap.productIds.filter((id) => {
        const p = snap.products[id];
        if (!p) return false;
        const matchCat = this.inventoryCategory === 'ALL' || p.config.kategori === this.inventoryCategory;
        const q = this.inventorySearch.trim().toLowerCase();
        const matchQ =
          !q ||
          p.config.nama.toLowerCase().includes(q) ||
          p.config.kategori.toLowerCase().includes(q) ||
          p.config.id.toLowerCase().includes(q);
        return matchCat && matchQ;
      });

      this.pagePanelEl.innerHTML = `
        <div class="page-header">
          <div>
            <div class="page-title">Data Persediaan Barang (${agg.totalJenisProduk} Jenis Produk)</div>
            <div class="page-sub">Data Simulasi tersimpan di browser · Total Stok Normal: ${fmtIdNum(agg.stokNormal)} · Total Barang Keluar: ${fmtIdNum(agg.totalKeluar)}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-green" id="btn-open-add-prod">+ Tambah Produk</button>
            <button type="button" class="btn-secondary" id="btn-open-inbound-top">+ Penerimaan Truk</button>
            <button type="button" class="btn-secondary" id="btn-open-reset-top">Reset Data Simulasi</button>
          </div>
        </div>
        ${this.productFeedback ? `<div class="${this.productFeedback.ok ? 'form-success' : 'form-error'}">${escapeHtml(this.productFeedback.msg)}</div>` : ''}

        <div class="card-white capacity-card">
          <div class="cap-top-row">
            <div>
              <div class="card-title">Kapasitas Gudang Dinamis</div>
              <div class="section-meta">
                Kapasitas gudang: <strong class="mono">${fmtIdNum(cap.maxCapacity)}</strong> unit ·
                Stok tersimpan: <strong class="mono">${fmtIdNum(cap.usedUnits)}</strong> unit ·
                Ruang tersedia: <strong class="mono">${fmtIdNum(cap.availableUnits)}</strong> unit ·
                Terpakai: <strong class="mono ${cap.full ? 'val-danger' : cap.nearFull ? 'val-warning' : 'val-green'}">${cap.percentUsed.toFixed(1).replace('.', ',')}%</strong>
              </div>
            </div>
            <div class="cap-controls">
              <input type="number" id="cap-input" class="cap-input mono" min="100" step="100" value="${cap.maxCapacity}" />
              <button type="button" class="btn-secondary" id="btn-cap-save">Ubah</button>
              <button type="button" class="btn-green" id="btn-add-rack">+ Tambah Rak (+500)</button>
            </div>
          </div>
          <div class="cap-bar-track">
            <div class="cap-bar-fill ${cap.full ? 'bar-danger' : cap.nearFull ? 'bar-warn' : ''}" style="width:${Math.min(100, cap.percentUsed)}%"></div>
          </div>
          <div class="cap-zones-mini">
            <span>Gudang Stok Normal: <strong class="mono val-green">${fmtIdNum(cap.usedUnits)} / ${fmtIdNum(cap.maxCapacity)}</strong> (${cap.extraRacks} rak tambahan)</span>
            <span>Area kedaluwarsa: <strong class="mono val-expired">${fmtIdNum(cap.expiredUsed)} / ${fmtIdNum(cap.expiredCapacity)}</strong> · Antrean: <strong class="mono val-warning">${fmtIdNum(cap.expiredQueued)}</strong>${cap.expiredTruckCallActive ? ' · Truk dipanggil' : ''}</span>
            <span>Gudang Rusak / Salah Kirim: <strong class="mono val-damaged">${fmtIdNum(cap.damagedUsed)} / ${fmtIdNum(cap.damagedCapacity)}</strong></span>
          </div>
          ${this.capacityFeedback ? `<div class="${this.capacityFeedback.ok ? 'form-success' : 'form-error'}" style="margin-top:8px">${escapeHtml(this.capacityFeedback.msg)}</div>` : ''}
        </div>

        ${
          snap.shortageAlerts.length > 0
            ? `<div class="shortage-banner">
                <strong>Notifikasi Kekurangan Stok Gudang (${snap.shortageAlerts.length} produk):</strong>
                ${snap.shortageAlerts.map((a) => `<div>• ${escapeHtml(a.message)}</div>`).join('')}
              </div>`
            : ''
        }

        <div class="card-white">
          <div class="table-toolbar">
            <input type="text" id="inv-search" class="search-input" placeholder="Cari nama produk atau kategori..." value="${escapeHtml(this.inventorySearch)}" />
            <div class="filter-row" style="margin-top:0">
              <button type="button" class="filter-btn ${this.inventoryCategory === 'ALL' ? 'active' : ''}" data-cat="ALL">Semua (${snap.productIds.length})</button>
              ${snap.categories
                .map(
                  (c) => `<button type="button" class="filter-btn ${this.inventoryCategory === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="table-scroll">
            <table class="inv-table inv-table-cards">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th>Kategori</th>
                  <th class="num-col">Gudang</th>
                  <th class="num-col">Etalase</th>
                  <th class="num-col">Normal</th>
                  <th class="num-col">Keluar</th>
                  <th class="num-col">Expired</th>
                  <th class="num-col">Rusak</th>
                  <th>Kedaluwarsa</th>
                  <th>Retur &amp; Hampir Expired</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${filteredIds
                  .map((id) => {
                    const p = snap.products[id];
                    const stCls =
                      p.statusEtalase === 'HABIS' ? 'val-danger' : p.statusEtalase === 'MENIPIS' ? 'val-warning' : 'val-green';
                    const nearExpiryQty = p.batches
                      .filter((batch) => isBatchNearExpiry(batch, p.config.nearExpiryDays ?? 30))
                      .reduce((total, batch) => total + batch.qty, 0);
                    return `
                      <tr>
                        <td class="cell-product" data-label="Produk">
                          <button type="button" class="inv-row-btn" data-jump-fix="${p.config.fixtureId}">${escapeHtml(p.config.nama)}</button>
                          <div class="section-meta">${escapeHtml(p.config.satuan)} · Min ${p.config.safetyStockEtalase} · Kap ${p.config.maxGudang} · Hampir Expired ${nearExpiryQty}</div>
                        </td>
                        <td class="cell-meta" data-label="Kategori">${escapeHtml(p.config.kategori)}</td>
                        <td class="num-col" data-label="Gudang">${p.stokGudang}</td>
                        <td class="num-col ${stCls}" data-label="Etalase" style="font-weight:700">${p.stokEtalase}</td>
                        <td class="num-col val-green" data-label="Normal" style="font-weight:600">${p.stokNormal}</td>
                        <td class="num-col val-sales" data-label="Keluar" style="font-weight:600">${p.totalKeluar}</td>
                        <td class="num-col val-expired" data-label="Expired">${p.stokKedaluwarsa}</td>
                        <td class="num-col val-damaged" data-label="Rusak">${p.stokRusak}</td>
                        <td class="mono cell-meta" data-label="Kedaluwarsa" style="font-size:11px;white-space:nowrap">${p.config.expiryDate || '-'}</td>
                        <td data-label="Aturan Retur &amp; Hampir Expired">
                          <select data-returnable data-pid="${id}" aria-label="Status retur ${escapeHtml(p.config.nama)}">
                            <option value="true" ${p.config.canReturn ? 'selected' : ''}>Bisa diretur</option>
                            <option value="false" ${p.config.canReturn ? '' : 'selected'}>Tidak dapat diretur (pembuangan)</option>
                          </select>
                          <label class="section-meta">Hampir expired dalam
                            <input type="number" data-near-expiry-days data-pid="${id}" min="0" max="3650" value="${p.config.nearExpiryDays ?? 30}" style="width:68px" /> hari
                          </label>
                          <button type="button" class="mini-btn" data-save-expiry-config data-pid="${id}">Simpan</button>
                        </td>
                        <td class="cell-status ${stCls}" data-label="Status" style="font-weight:700;white-space:nowrap">${p.statusEtalase}</td>
                        <td class="cell-actions" data-label="Aksi">
                          <button type="button" class="mini-btn act-masuk-mini" data-p-act="masuk" data-pid="${id}">+Masuk</button>
                          <button type="button" class="mini-btn act-restock-mini" data-p-act="restock" data-pid="${id}">Restock</button>
                          <button type="button" class="mini-btn act-exp-mini" data-p-act="exp" data-pid="${id}">Expired</button>
                          <button type="button" class="mini-btn act-rusak-mini" data-p-act="rusak" data-pid="${id}">Rusak</button>
                        </td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      this.pagePanelEl.querySelector('#btn-open-add-prod')?.addEventListener('click', () => this.openAddProductModal());
      this.pagePanelEl.querySelector('#btn-open-inbound-top')?.addEventListener('click', () => this.openInboundModal());
      this.pagePanelEl.querySelector('#btn-open-reset-top')?.addEventListener('click', () => this.openResetConfirmModal());

      this.pagePanelEl.querySelector('#btn-add-rack')?.addEventListener('click', () => {
        this.capacityFeedback = { ok: true, msg: 'Rak baru berhasil ditambahkan (+500 unit kapasitas gudang).' };
        this.store.addWarehouseRack();
      });
      this.pagePanelEl.querySelector('#btn-cap-save')?.addEventListener('click', () => {
        const val = Number((this.pagePanelEl.querySelector('#cap-input') as HTMLInputElement).value);
        const res = this.store.setWarehouseCapacity(val);
        this.capacityFeedback = res.ok
          ? { ok: true, msg: `Kapasitas maksimal gudang diperbarui menjadi ${fmtIdNum(val)} unit.` }
          : { ok: false, msg: res.error || 'Gagal memperbarui kapasitas.' };
        this.renderPageContent(this.latestSnap);
      });

      const searchEl = this.pagePanelEl.querySelector('#inv-search') as HTMLInputElement | null;
      searchEl?.addEventListener('input', () => {
        this.inventorySearch = searchEl.value;
        this.renderPageContent(this.latestSnap);
        const nextEl = this.pagePanelEl.querySelector('#inv-search') as HTMLInputElement | null;
        if (nextEl) {
          nextEl.focus();
          nextEl.setSelectionRange(this.inventorySearch.length, this.inventorySearch.length);
        }
      });

      this.pagePanelEl.querySelectorAll('[data-cat]').forEach((btn) =>
        btn.addEventListener('click', () => {
          this.inventoryCategory = (btn as HTMLElement).dataset.cat || 'ALL';
          this.renderPageContent(this.latestSnap);
        })
      );
      this.pagePanelEl.querySelectorAll('[data-jump-fix]').forEach((el) => {
        el.addEventListener('click', () => {
          const fid = (el as HTMLElement).dataset.jumpFix as FixtureId;
          this.switchSection('dashboard');
          this.store.selectObject(fid);
        });
      });
      this.pagePanelEl.querySelectorAll('[data-p-act]').forEach((el) => {
        el.addEventListener('click', () => {
          const act = (el as HTMLElement).dataset.pAct;
          const pid = (el as HTMLElement).dataset.pid!;
          if (act === 'masuk') this.openInboundModal(pid);
          else if (act === 'restock') this.openStockActionModal('restock', pid);
          else if (act === 'exp') this.openStockActionModal('expired', pid);
          else if (act === 'rusak') this.openStockActionModal('damaged', pid);
        });
      });
      this.pagePanelEl.querySelectorAll('[data-save-expiry-config]').forEach((el) => {
        el.addEventListener('click', () => {
          const pid = (el as HTMLElement).dataset.pid!;
          const row = (el as HTMLElement).closest('tr');
          const returnable = row?.querySelector('[data-returnable]') as HTMLSelectElement | null;
          const nearExpiryDays = row?.querySelector('[data-near-expiry-days]') as HTMLInputElement | null;
          if (!returnable || !nearExpiryDays) return;
          const result = this.store.updateProductConfig(pid, {
            canReturn: returnable.value === 'true',
            nearExpiryDays: Number(nearExpiryDays.value),
          });
          this.productFeedback = result.ok
            ? { ok: true, msg: `Aturan retur dan hampir expired untuk ${this.latestSnap.products[pid].config.nama} diperbarui.` }
            : { ok: false, msg: result.error || 'Gagal memperbarui aturan produk.' };
          this.renderPageContent(this.latestSnap);
        });
      });
      return;
    }

    if (this.activeSection === 'barang_keluar') {
      const firstId = snap.productIds[0];
      const selectedProd = snap.products[firstId];
      const perProductTotals = snap.productIds
        .map((id) => snap.products[id])
        .filter((p) => p && p.totalKeluar > 0)
        .sort((a, b) => b.totalKeluar - a.totalKeluar);

      this.pagePanelEl.innerHTML = `
        <div class="page-header">
          <div>
            <div class="page-title">Transaksi Penjualan (Kasir — Flow Out)</div>
            <div class="page-sub">Mencatat barang terjual, petugas kasir, dan perubahan stok etalase; nominal pembayaran tidak dicatat.</div>
          </div>
          <div class="header-status mono val-sales">Total Keluar: ${fmtIdNum(agg.totalKeluar)} unit</div>
        </div>

        <div class="grid-2">
          <div class="card-white">
            <div class="card-title">Formulir Transaksi Penjualan</div>
            <div class="section-meta" style="margin-bottom:10px">
              Kasir bertugas: <strong>${escapeHtml(CASHIER_PROFILE?.nama || 'Petugas kasir belum tersedia')}</strong>. Transaksi hanya mengurangi <strong>Stok Normal Etalase</strong>.
            </div>
            <form id="form-outbound" class="modal-form">
              <label class="field-group">
                <span>Pilih Produk</span>
                <select id="out-prod" required>
                  ${snap.productIds
                    .map((id) => {
                      const p = snap.products[id];
                      const sellable = getUnexpiredBatchQty(p.batches);
                      return `<option value="${id}">${escapeHtml(p.config.nama)} — Layak jual: ${sellable} ${escapeHtml(p.config.satuan)} (Etalase: ${p.stokEtalase})</option>`;
                    })
                    .join('')}
                </select>
              </label>

              <div class="field-row-2">
                <label class="field-group">
                  <span>Jumlah Terjual (<span id="out-unit">${escapeHtml(selectedProd?.config.satuan || 'unit')}</span>)</span>
                  <input type="number" id="out-qty" min="1" value="5" required />
                </label>
                <label class="field-group">
                  <span>Tanggal &amp; Waktu Pencatatan</span>
                  <input type="datetime-local" id="out-dt" value="${nowLocalInputValue()}" required />
                </label>
              </div>

              <label class="field-group">
                <span>Keterangan Transaksi (Opsional)</span>
                <input type="text" id="out-note" placeholder="Catatan transaksi" />
              </label>

              <div id="out-preview" class="modal-cap-note mono">
                Stok layak jual saat ini: ${selectedProd ? getUnexpiredBatchQty(selectedProd.batches) : 0}
              </div>

              ${!CASHIER_PROFILE?.nama.trim() ? '<div class="form-error">Petugas kasir belum tersedia. Transaksi penjualan tidak dapat diproses.</div>' : ''}
              ${this.outboundFeedback ? `<div class="${this.outboundFeedback.ok ? 'form-success' : 'form-error'}">${escapeHtml(this.outboundFeedback.msg)}</div>` : ''}

              <button type="submit" class="btn-green" ${CASHIER_PROFILE?.nama.trim() ? '' : 'disabled'}>Konfirmasi Transaksi Penjualan</button>
            </form>
          </div>

          <div class="card-white">
            <div class="card-title">Ringkasan Barang Terjual per Produk</div>
            <div class="kpi-row-2" style="margin:8px 0 12px">
              <div class="inspector-stat">
                <div class="kpi-label">Total Barang Keluar</div>
                <div class="mono val-sales" style="font-size:20px;font-weight:700">${fmtIdNum(agg.totalKeluar)} unit</div>
              </div>
              <div class="inspector-stat">
                <div class="kpi-label">Jumlah Transaksi</div>
                <div class="mono" style="font-size:20px;font-weight:700">${snap.outboundHistory.length} entri</div>
              </div>
            </div>
            ${
              perProductTotals.length === 0
                ? '<div class="section-meta">Belum ada barang keluar yang dicatat.</div>'
                : `<div class="table-scroll"><table class="inv-table">
                    <thead><tr><th>Produk</th><th class="num-col">Total Keluar</th><th class="num-col">Sisa Etalase</th></tr></thead>
                    <tbody>
                      ${perProductTotals
                        .map(
                          (p) => `<tr>
                            <td><strong>${escapeHtml(p.config.nama)}</strong></td>
                            <td class="num-col val-sales" style="font-weight:700">${p.totalKeluar} ${escapeHtml(p.config.satuan)}</td>
                            <td class="num-col">${p.stokEtalase}</td>
                          </tr>`
                        )
                        .join('')}
                    </tbody>
                  </table></div>`
            }
          </div>
        </div>

        <div class="card-white">
          <div class="card-title">Riwayat Transaksi Penjualan</div>
          <div class="table-scroll">
            <table class="inv-table">
              <thead>
                <tr>
                  <th>Tanggal &amp; Waktu</th>
                  <th>Simulasi</th>
                  <th>Produk</th>
                  <th class="num-col">Jumlah</th>
                  <th class="num-col">Etalase Sebelum</th>
                  <th class="num-col">Etalase Sesudah</th>
                  <th>Kasir</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                ${
                  snap.outboundHistory.length === 0
                    ? '<tr><td colspan="8" class="section-meta">Belum ada riwayat transaksi penjualan.</td></tr>'
                    : snap.outboundHistory
                        .slice(0, 50)
                        .map(
                          (r) => `<tr>
                            <td class="mono" style="white-space:nowrap">${escapeHtml(r.tanggalWaktu.replace('T', ' '))}</td>
                            <td class="mono">${escapeHtml(r.waktuSimulasi)}</td>
                            <td><strong>${escapeHtml(r.productName)}</strong></td>
                            <td class="num-col val-sales" style="font-weight:700">-${r.qty} ${escapeHtml(r.satuan)}</td>
                            <td class="num-col">${r.etalaseBefore}</td>
                            <td class="num-col" style="font-weight:700">${r.etalaseAfter}</td>
                            <td>${escapeHtml(r.cashierName || 'Tidak tercatat')}</td>
                            <td>${escapeHtml(r.note || '-')}</td>
                          </tr>`
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      `;

      const outProdSel = this.pagePanelEl.querySelector('#out-prod') as HTMLSelectElement;
      const outQtyInput = this.pagePanelEl.querySelector('#out-qty') as HTMLInputElement;
      const outUnit = this.pagePanelEl.querySelector('#out-unit') as HTMLElement;
      const outPreview = this.pagePanelEl.querySelector('#out-preview') as HTMLElement;

      const updatePreview = () => {
        const p = this.latestSnap.products[outProdSel.value];
        const q = Math.max(0, Number(outQtyInput.value) || 0);
        if (!p) return;
        const sellable = getUnexpiredBatchQty(p.batches);
        outUnit.textContent = p.config.satuan;
        const ok = q <= sellable;
        outPreview.className = `modal-cap-note mono ${ok ? '' : 'cap-danger'}`;
        outPreview.textContent = ok
          ? `Stok layak jual ${p.config.nama}: ${sellable} → ${sellable - q} ${p.config.satuan} (Etalase ${p.stokEtalase}, termasuk nonlayak bila ada)`
          : `Stok layak jual tidak cukup! Tersedia: ${sellable} ${p.config.satuan}, diminta: ${q}. Barang expired tidak dapat dijual.`;
      };
      outProdSel.addEventListener('change', updatePreview);
      outQtyInput.addEventListener('input', updatePreview);
      updatePreview();

      (this.pagePanelEl.querySelector('#form-outbound') as HTMLFormElement).addEventListener('submit', (e) => {
        e.preventDefault();
        const pid = outProdSel.value;
        const qty = Number(outQtyInput.value);
        const dt = (this.pagePanelEl.querySelector('#out-dt') as HTMLInputElement).value;
        const note = (this.pagePanelEl.querySelector('#out-note') as HTMLInputElement).value;
        const res = this.store.recordOutbound(pid, qty, dt, note);
        if (!res.ok) {
          this.outboundFeedback = { ok: false, msg: res.error || 'Transaksi ditolak.' };
        } else {
          const r = res.record!;
          this.outboundFeedback = {
            ok: true,
            msg: `Transaksi oleh ${r.cashierName} berhasil: ${r.qty} ${r.satuan} ${r.productName}. Etalase: ${r.etalaseBefore} → ${r.etalaseAfter}.`,
          };
        }
        this.renderPageContent(this.latestSnap);
      });
      return;
    }

    if (this.activeSection === 'stock_flow') {
      const pr = snap.params;
      this.pagePanelEl.innerHTML = `
        <div class="page-header">
          <div>
            <div class="page-title">Diagram Stock and Flow — System Dynamics</div>
            <div class="page-sub">5 stok dan flow keluar Kasir, Retur ke Supplier, Pembuangan, serta Pengangkutan Sampah</div>
          </div>
        </div>

        <div class="card-white">
          <div class="card-title">Diagram Stok &amp; Aliran Langsung</div>
          <svg class="sd-diagram-svg" viewBox="0 0 980 360" role="img" aria-label="Diagram Stock and Flow HVR Mart">
            <defs>
              <marker id="arr-blue" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb"/>
              </marker>
              <marker id="arr-green" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#15803d"/>
              </marker>
              <marker id="arr-cyan" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#0891b2"/>
              </marker>
              <marker id="arr-orange" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#ea580c"/>
              </marker>
              <marker id="arr-purple" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#7c3aed"/>
              </marker>
              <marker id="arr-teal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e"/>
              </marker>
              <marker id="arr-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#b91c1c"/>
              </marker>
            </defs>

            <line x1="165" y1="88" x2="265" y2="88" stroke="#2563eb" stroke-width="3" marker-end="url(#arr-blue)"/>
            <text x="215" y="74" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2563eb">Masuk (${agg.totalMasukLayak})</text>

            <line x1="455" y1="88" x2="555" y2="88" stroke="#15803d" stroke-width="3" marker-end="url(#arr-green)"/>
            <text x="505" y="74" text-anchor="middle" font-size="10.5" font-weight="700" fill="#15803d">Restock (${agg.totalRestock})</text>

            <line x1="745" y1="88" x2="835" y2="88" stroke="#0891b2" stroke-width="3" marker-end="url(#arr-cyan)"/>
            <text x="790" y="72" text-anchor="middle" font-size="10" font-weight="700" fill="#0891b2">Flow Out (${agg.totalKeluar})</text>

            <path d="M 92 126 L 92 224 L 265 224" fill="none" stroke="#7c3aed" stroke-width="2.5" stroke-dasharray="6 4" marker-end="url(#arr-purple)"/>
            <text x="178" y="214" text-anchor="middle" font-size="10" font-weight="700" fill="#7c3aed">Salah Kirim / Rusak (${agg.totalMasukRusak})</text>

            <path d="M 650 126 L 650 224 L 710 224" fill="none" stroke="#ea580c" stroke-width="2.5" marker-end="url(#arr-orange)"/>
            <path d="M 605 126 L 605 176 L 370 176 L 370 190" fill="none" stroke="#7c3aed" stroke-width="2.5" marker-end="url(#arr-purple)"/>
            <text x="488" y="168" text-anchor="middle" font-size="10" font-weight="700" fill="#7c3aed">Rusak Kemasan</text>
            <path d="M 560 264 L 560 280 L 600 280 L 600 300" fill="none" stroke="#0f766e" stroke-width="2.5" marker-end="url(#arr-teal)"/>
            <text x="590" y="294" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f766e">Retur (${agg.totalRetur})</text>
            <line x1="710" y1="227" x2="735" y2="227" stroke="#b91c1c" stroke-width="2.5" marker-end="url(#arr-red)"/>
            <text x="722" y="216" text-anchor="middle" font-size="8" font-weight="700" fill="#b91c1c">K6</text>
            <path d="M 847 264 L 847 300" fill="none" stroke="#15803d" stroke-width="2.5" marker-end="url(#arr-green)"/>
            <text x="847" y="288" text-anchor="middle" font-size="8.5" font-weight="700" fill="#15803d">Diangkut (${agg.totalSampahDiangkut})</text>

            <rect x="20" y="50" width="145" height="76" rx="10" fill="#eff6ff" stroke="#2563eb" stroke-width="2"/>
            <text x="92" y="80" text-anchor="middle" font-size="11.5" font-weight="800" fill="#1d4ed8">PEMASOK (TRUK)</text>
            <text x="92" y="100" text-anchor="middle" font-size="10" fill="#475569">K1 Bongkar &amp; Cek</text>

            <rect x="265" y="48" width="190" height="80" rx="10" fill="#ecfdf3" stroke="#15803d" stroke-width="2.5"/>
            <text x="360" y="75" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">STOK NORMAL GUDANG</text>
            <text x="360" y="108" text-anchor="middle" font-size="22" font-weight="800" font-family="IBM Plex Mono, monospace" fill="#15803d">${agg.stokGudang}</text>

            <rect x="555" y="48" width="190" height="80" rx="10" fill="#ecfdf3" stroke="#22c55e" stroke-width="2.5"/>
            <text x="650" y="75" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">STOK NORMAL ETALASE</text>
            <text x="650" y="108" text-anchor="middle" font-size="22" font-weight="800" font-family="IBM Plex Mono, monospace" fill="#15803d">${agg.stokEtalase}</text>

            <rect x="835" y="52" width="125" height="72" rx="10" fill="#ecfeff" stroke="#0891b2" stroke-width="2.2"/>
            <text x="897" y="80" text-anchor="middle" font-size="10.5" font-weight="800" fill="#0e7490">BARANG KELUAR</text>
            <text x="897" y="99" text-anchor="middle" font-size="10" fill="#475569">Kasir Manual</text>

            <rect x="265" y="190" width="210" height="74" rx="10" fill="#f5f3ff" stroke="#7c3aed" stroke-width="2.2"/>
            <text x="370" y="216" text-anchor="middle" font-size="10.5" font-weight="700" fill="#6d28d9">STOK RUSAK / SALAH KIRIM</text>
            <text x="370" y="244" text-anchor="middle" font-size="20" font-weight="800" font-family="IBM Plex Mono, monospace" fill="#7c3aed">${agg.stokRusak}</text>

            <rect x="520" y="190" width="190" height="74" rx="10" fill="#fff7ed" stroke="#ea580c" stroke-width="2.2"/>
            <text x="615" y="216" text-anchor="middle" font-size="10.5" font-weight="700" fill="#c2410c">STOK KEDALUWARSA</text>
            <text x="615" y="244" text-anchor="middle" font-size="20" font-weight="800" font-family="IBM Plex Mono, monospace" fill="#ea580c">${agg.stokKedaluwarsa}</text>

            <rect x="510" y="300" width="190" height="48" rx="8" fill="#f0fdfa" stroke="#0f766e" stroke-width="2"/>
            <text x="605" y="320" text-anchor="middle" font-size="10.5" font-weight="800" fill="#0f766e">RETUR KE SUPPLIER</text>
            <text x="605" y="338" text-anchor="middle" font-size="9.5" fill="#475569">K5 · ${agg.totalRetur} unit</text>

            <rect x="735" y="190" width="225" height="74" rx="10" fill="#f0fdf4" stroke="#15803d" stroke-width="2.2"/>
            <text x="847" y="216" text-anchor="middle" font-size="10.5" font-weight="700" fill="#166534">STOK TEMPAT SAMPAH</text>
            <text x="847" y="244" text-anchor="middle" font-size="20" font-weight="800" font-family="IBM Plex Mono, monospace" fill="#15803d">${agg.stokTempatSampah}</text>

            <rect x="735" y="300" width="225" height="48" rx="8" fill="#ecfdf3" stroke="#15803d" stroke-width="2"/>
            <text x="847" y="320" text-anchor="middle" font-size="10.5" font-weight="800" fill="#166534">DIANGKUT TRUK SAMPAH</text>
            <text x="847" y="338" text-anchor="middle" font-size="9.5" fill="#475569">${agg.totalSampahDiangkut} unit</text>
          </svg>
        </div>

        <div class="grid-2">
          <div class="card-white">
            <div class="card-title">Persamaan System Dynamics</div>
            <div class="sd-eq" style="margin-top:8px">
              StokNormalGudang = GudangSebelumnya + BarangMasukLayak - Restock<br/>
              StokNormalEtalase = EtalaseSebelumnya + Restock - BarangKeluar - Kedaluwarsa - Rusak<br/>
              StokKedaluwarsa(t) = StokKedaluwarsa(t-1) + Masuk Gudang/Etalase/Antrean - Retur - Pembuangan<br/>
              StokTempatSampah(t) = StokTempatSampah(t-1) + Pembuangan K6 - Diangkut Truk Sampah<br/>
              Antrean(t) = Antrean(t-1) + Expired tidak tertampung - Antrean masuk area<br/>
              StokRusak = RusakSebelumnya + BarangRusak / SalahKirim<br/>
              FlowOut (BarangKeluar) = Dicatat manual melalui menu Kasir (${agg.totalKeluar} unit)<br/>
              <strong>Total Stok Normal = Gudang + Etalase (${agg.stokNormal})</strong>
            </div>
          </div>

          <div class="card-white">
            <div class="card-title">Parameter Operasional</div>
            <label class="param-check">
              <input type="checkbox" id="p-auto-restock" ${pr.autoRestock ? 'checked' : ''} />
              <span>Auto-Restock K2 saat etalase ≤ Safety Stock</span>
            </label>
            <label class="param-check">
              <input type="checkbox" id="p-auto-deliv" ${pr.autoDelivery ? 'checked' : ''} />
              <span>Auto-Pengiriman truk saat gudang ≤ ROP (rotasi semua produk)</span>
            </label>
            <div class="param-row">
              <label><span>Laju Kedaluwarsa (K3 / FEFO)</span><span class="mono" id="val-expiry">${pr.expiryMultiplier.toFixed(1)}x</span></label>
              <input type="range" id="p-expiry" min="0.2" max="3.0" step="0.1" value="${pr.expiryMultiplier}" />
            </div>
            <div class="param-row">
              <label><span>Laju Kerusakan Kemasan (K3)</span><span class="mono" id="val-damage">${pr.damageMultiplier.toFixed(1)}x</span></label>
              <input type="range" id="p-damage" min="0.2" max="3.0" step="0.1" value="${pr.damageMultiplier}" />
            </div>
            <div class="param-row">
              <label><span>Peluang Salah Kirim Truk Otomatis</span><span class="mono" id="val-wrong">${Math.round(pr.wrongDeliveryRate * 100)}%</span></label>
              <input type="range" id="p-wrong" min="0" max="0.5" step="0.05" value="${pr.wrongDeliveryRate}" />
            </div>
          </div>
        </div>
      `;

      this.pagePanelEl.querySelector('#p-auto-restock')?.addEventListener('change', (e) =>
        this.store.updateParams({ autoRestock: (e.target as HTMLInputElement).checked })
      );
      this.pagePanelEl.querySelector('#p-auto-deliv')?.addEventListener('change', (e) =>
        this.store.updateParams({ autoDelivery: (e.target as HTMLInputElement).checked })
      );

      const bindSlider = (
        inputSel: string,
        valSel: string,
        key: 'expiryMultiplier' | 'damageMultiplier' | 'wrongDeliveryRate',
        fmt: (v: number) => string
      ) => {
        const el = this.pagePanelEl.querySelector(inputSel) as HTMLInputElement | null;
        const valEl = this.pagePanelEl.querySelector(valSel) as HTMLElement | null;
        if (!el) return;
        el.addEventListener('pointerdown', () => {
          this.isDraggingParam = true;
        });
        el.addEventListener('input', () => {
          const num = Number(el.value);
          if (valEl) valEl.textContent = fmt(num);
          this.store.updateParams({ [key]: num });
        });
        const release = () => {
          if (!this.isDraggingParam) return;
          this.isDraggingParam = false;
          this.renderPageContent(this.latestSnap);
        };
        el.addEventListener('pointerup', release);
        el.addEventListener('change', release);
      };

      bindSlider('#p-expiry', '#val-expiry', 'expiryMultiplier', (v) => `${v.toFixed(1)}x`);
      bindSlider('#p-damage', '#val-damage', 'damageMultiplier', (v) => `${v.toFixed(1)}x`);
      bindSlider('#p-wrong', '#val-wrong', 'wrongDeliveryRate', (v) => `${Math.round(v * 100)}%`);
      return;
    }

    if (this.activeSection === 'grafik') {
      this.pagePanelEl.innerHTML = `
        <div class="page-header">
          <div>
            <div class="page-title">Grafik Persediaan Real-Time</div>
            <div class="page-sub">Data Simulasi · Flow Kasir, Retur, Pembuangan, dan Pengangkutan Sampah</div>
          </div>
        </div>
        <div class="card-white">
          <div class="card-title">Perubahan 5 Variabel Stok</div>
          <canvas id="chart-stock-lines" class="chart-canvas"></canvas>
          <div class="chart-legend">
            <span class="legend-item"><i class="legend-swatch" style="background:#166534"></i>Stok Normal Gudang</span>
            <span class="legend-item"><i class="legend-swatch" style="background:#22c55e"></i>Stok Normal Etalase</span>
            <span class="legend-item"><i class="legend-swatch" style="background:#ea580c"></i>Kedaluwarsa</span>
            <span class="legend-item"><i class="legend-swatch" style="background:#7c3aed"></i>Rusak / Salah Kirim</span>
            <span class="legend-item"><i class="legend-swatch" style="background:#15803d"></i>Tempat Sampah</span>
          </div>
        </div>
        <div class="grid-2">
          <div class="card-white">
            <div class="card-title">Akumulasi Total Aliran (Flow)</div>
            <canvas id="chart-flow-bars" class="chart-canvas"></canvas>
          </div>
          <div class="card-white">
            <div class="card-title">Perbandingan Stok Normal per Produk (12 Teratas)</div>
            <canvas id="chart-product-comp" class="chart-canvas"></canvas>
            <div class="chart-legend">
              <span class="legend-item"><i class="legend-swatch" style="background:#166534"></i>Gudang</span>
              <span class="legend-item"><i class="legend-swatch" style="background:#16a34a"></i>Etalase Normal</span>
              <span class="legend-item"><i class="legend-swatch" style="background:#eab308"></i>Menipis</span>
              <span class="legend-item"><i class="legend-swatch" style="background:#dc2626"></i>Habis</span>
            </div>
          </div>
        </div>
      `;

      const lineC = this.pagePanelEl.querySelector('#chart-stock-lines') as HTMLCanvasElement;
      const barC = this.pagePanelEl.querySelector('#chart-flow-bars') as HTMLCanvasElement;
      const compC = this.pagePanelEl.querySelector('#chart-product-comp') as HTMLCanvasElement;
      if (lineC) drawStockLineChart(lineC, snap.history);
      if (barC) {
        drawFlowTotalsBarChart(barC, {
          masukLayak: agg.totalMasukLayak,
          restock: agg.totalRestock,
          barangKeluar: agg.totalKeluar,
          kedaluwarsa: agg.totalKedaluwarsa,
          rusak: agg.totalRusak,
          retur: agg.totalRetur,
          pembuangan: agg.totalPembuangan,
          sampahDiangkut: agg.totalSampahDiangkut,
        });
      }
      if (compC) drawProductComparisonChart(compC, snap.productIds, snap.products);
      return;
    }

    if (this.activeSection === 'riwayat') {
      const filtered = snap.logs.filter((l) => {
        if (this.logFilter === 'ALL') return true;
        if (this.logFilter === 'RESTOCK_BERHASIL') return l.type === 'RESTOCK_BERHASIL' || l.type === 'RESTOCK';
        return l.type === this.logFilter;
      });
      const typeColors: Record<FlowEventType, string> = {
        BARANG_MASUK: '#2563eb',
        RESTOCK: '#15803d',
        RESTOCK_BERHASIL: '#15803d',
        BARANG_KELUAR: '#0891b2',
        STOK_GUDANG_KURANG: '#dc2626',
        STOK_HABIS: '#dc2626',
        KEDALUWARSA: '#ea580c',
        RUSAK: '#7c3aed',
        SALAH_KIRIM: '#7c3aed',
        RETUR_KE_SUPPLIER: '#0f766e',
        PEMUSNAHAN: '#b91c1c',
        PEMBUANGAN_KE_TEMPAT_SAMPAH: '#b91c1c',
        PENGANGKUTAN_SAMPAH: '#15803d',
        PERINGATAN_ROP: '#ca8a04',
        SISTEM: '#475569',
      };

      this.pagePanelEl.innerHTML = `
        <div class="page-header">
          <div>
            <div class="page-title">Riwayat Pemeriksaan &amp; Simulasi</div>
            <div class="page-sub">${filtered.length} catatan operasional tersimpan di localStorage</div>
          </div>
          <div class="filter-row">
            ${LOG_FILTERS.map(
              (f) => `<button type="button" class="filter-btn ${this.logFilter === f.id ? 'active' : ''}" data-log-filter="${f.id}">${f.label}</button>`
            ).join('')}
          </div>
        </div>
        <div class="card-white">
          <div class="table-scroll">
            <table class="inv-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Kategori</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                ${
                  filtered.length === 0
                    ? '<tr><td colspan="3" class="section-meta">Belum ada aktivitas pada filter ini.</td></tr>'
                    : filtered
                        .slice(0, 70)
                        .map(
                          (l) => `
                            <tr>
                              <td class="mono" style="white-space:nowrap">${escapeHtml(l.waktuSimulasi)}</td>
                              <td style="font-weight:700;color:${typeColors[l.type]};white-space:nowrap">${l.type.replace(/_/g, ' ')}</td>
                              <td>${escapeHtml(l.pesan)}</td>
                            </tr>
                          `
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      `;

      this.pagePanelEl.querySelectorAll('[data-log-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.logFilter = (btn as HTMLElement).dataset.logFilter || 'ALL';
          this.renderPageContent(this.latestSnap);
        });
      });
      return;
    }

    if (this.activeSection === 'informasi') {
      this.pagePanelEl.innerHTML = `
        <div class="page-header">
          <div>
            <div class="page-title">Informasi Sistem</div>
            <div class="page-sub">Konsep simulasi, penyimpanan lokal, dan pengaturan visual 3D</div>
          </div>
        </div>
        <div class="grid-2">
          <div class="card-white">
            <div class="card-title">Tentang Simulasi HVR Mart</div>
            <p class="section-meta" style="margin-top:6px">
              <strong>"Pemodelan Stock and Flow Pengelolaan Persediaan Barang pada Toko HVR Mart Menggunakan Pendekatan System Dynamics."</strong>
            </p>
            <p class="section-meta" style="margin-top:8px">
              Mendukung <strong>${agg.totalJenisProduk} jenis produk</strong> dinamis, penambahan produk baru, formulir <strong>Penerimaan Barang dari Truk</strong>, kapasitas gudang bertingkat (${fmtIdNum(cap.maxCapacity)} unit), serta pencatatan <strong>Transaksi Penjualan oleh Kasir</strong> sebagai <em>Flow Out</em> persediaan.
            </p>
          </div>
          <div class="card-white">
            <div class="card-title">Visualisasi 3D</div>
            <div class="section-meta">Pilih informasi yang ingin ditampilkan pada simulasi.</div>
            <div class="option-row visual-options">
              <label class="param-check" style="margin-top:0">
                <input type="checkbox" id="opt-arrows" ${this.showArrows ? 'checked' : ''} />
                <span>Panah Aliran 3D</span>
              </label>
              <label class="param-check" style="margin-top:0">
                <input type="checkbox" id="opt-zones" ${this.showZoneLabels ? 'checked' : ''} />
                <span>Label Zona Gudang</span>
              </label>
            </div>
            <details class="advanced-settings" ${this.advancedSettingsOpen ? 'open' : ''}>
              <summary>Pengaturan lanjutan</summary>
              <div class="advanced-settings-content">
                <p class="section-meta">Reset akan mengembalikan data simulasi ke kondisi awal.</p>
                <button type="button" id="btn-info-reset" class="btn-danger">Reset Data Simulasi</button>
              </div>
            </details>
          </div>
        </div>
        <div class="card-white">
          <div class="card-title">Identitas 6 Karyawan</div>
          <div class="staff-grid" style="margin-top:10px">
            <div class="inspector-stat"><strong class="val-inbound">Biru — K1 Budi (Penerimaan)</strong><div class="section-meta">Menunggu truk tiba &amp; pintu terbuka, membongkar kardus satu per satu ke Area Penerimaan.</div></div>
            <div class="inspector-stat"><strong class="val-green">Hijau — K2 Andi (Restock)</strong><div class="section-meta">Memeriksa rak kosong/menipis &amp; mengisi ulang dari Gudang Stok Normal.</div></div>
            <div class="inspector-stat"><strong class="val-expired">Oranye — K3 Sari (QC)</strong><div class="section-meta">Memeriksa kedaluwarsa, kerusakan &amp; salah kirim lalu memisahkan ke rak khusus.</div></div>
            <div class="inspector-stat"><strong style="color:#c2410c">Merah bata — K5 Rina (Retur)</strong><div class="section-meta">Memindahkan produk kedaluwarsa yang dapat diretur ke supplier; muatan maksimal 100 unit per perjalanan.</div></div>
            <div class="inspector-stat"><strong style="color:#7f1d1d">Merah gelap — K6 Dewi (Pembuangan)</strong><div class="section-meta">Membawa produk yang tidak dapat diretur ke tempat sampah, merusak kemasan, dan mencatat stok sampah setelah selesai.</div></div>
            <div class="inspector-stat"><strong style="color:#15803d">Hijau — Truk Sampah</strong><div class="section-meta">Mengangkut isi tempat sampah ketika mencapai 100 unit melalui jalur terpisah.</div></div>
            <div class="inspector-stat"><strong class="val-green">Hijau — K4 ${escapeHtml(CASHIER_PROFILE?.nama || 'Kasir belum ditetapkan')} (Kasir)</strong><div class="section-meta">Melayani transaksi penjualan dan mencatat barang keluar di Area Kasir / Checkout.</div></div>
          </div>
        </div>
      `;

      this.pagePanelEl.querySelector('#opt-arrows')?.addEventListener('change', (e) => {
        this.showArrows = (e.target as HTMLInputElement).checked;
        this.scene?.setFlowArrowsVisible(this.showArrows);
      });
      this.pagePanelEl.querySelector('#opt-zones')?.addEventListener('change', (e) => {
        this.showZoneLabels = (e.target as HTMLInputElement).checked;
        this.scene?.setZoneLabelsVisible(this.showZoneLabels);
      });
      this.pagePanelEl.querySelector<HTMLDetailsElement>('.advanced-settings')?.addEventListener('toggle', (e) => {
        this.advancedSettingsOpen = (e.currentTarget as HTMLDetailsElement).open;
      });
      this.pagePanelEl.querySelector('#btn-info-reset')?.addEventListener('click', () => this.openResetConfirmModal());
    }
  }

  public dispose(): void {
    window.clearInterval(this.staffRefreshTimer);
    this.scene?.dispose();
  }
}
