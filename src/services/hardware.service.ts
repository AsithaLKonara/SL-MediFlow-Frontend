/**
 * Customer Display & Hardware Bridge Facade for SL MediFlow
 * Coordinates dual-screen BroadcastChannel sync, Multi-Screen Window Management API,
 * serial COM port discovery, and physical pole display synchronization.
 */

import {
  poleDisplayService,
  fetchWithTimeout,
  type PoleDisplayConfig,
  type PoleDisplayProtocol,
  type PriceDisplayIndicator,
} from './pole-display.service';

export const CUSTOMER_DISPLAY_CHANNEL = 'slmediflow_pos_customer_display';
export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:18181';

export interface CustomerDisplayCartItem {
  id: string;
  name: string;
  qty: number;
  price: number;
}

export interface CustomerDisplayState {
  storeName: string;
  cashier: string;
  lastScannedItem?: {
    name: string;
    qty: number;
    priceLkr: number;
  };
  itemCount: number;
  subtotalLkr: number;
  discountLkr: number;
  discountLabel?: string;
  totalLkr: number;
  amountPaidLkr?: number;
  changeDueLkr?: number;
  lankaQrCode?: string;
  paymentMethod?: 'CASH' | 'CARD' | 'BANK' | 'QR' | string | null;
  cart?: CustomerDisplayCartItem[];
  items?: CustomerDisplayCartItem[] | any[];
  status: 'IDLE' | 'SCANNING' | 'PAYMENT' | 'COMPLETED';
}

export interface PoleDisplayBridgePayload {
  port?: string;
  baudRate?: number;
  protocol?: PoleDisplayProtocol;
  line1?: string;
  line2?: string;
  data?: string;
}

export class HardwareBridgeClient {
  private url: string;

  constructor(options: { url?: string } = {}) {
    this.url = (options.url || DEFAULT_BRIDGE_URL).replace(/\/+$/, '');
  }

  async listPrinters(): Promise<Array<{ name: string; isDefault?: boolean }>> {
    const res = await fetchWithTimeout(
      `${this.url}/printers`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      2000
    );
    if (!res.ok) throw new Error(`Bridge returned HTTP ${res.status}`);
    const body = await res.json();
    if (Array.isArray(body)) return body;
    return body.data || body.printers || [];
  }

  async sendPoleDisplay(
    payload: PoleDisplayBridgePayload
  ): Promise<{ success: boolean; message?: string }> {
    const res = await fetchWithTimeout(
      `${this.url}/pole-display`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      3000
    );
    if (!res.ok) throw new Error(`Pole display command failed (HTTP ${res.status})`);
    return await res.json().catch(() => ({ success: true }));
  }

  async listSerialPorts(): Promise<string[]> {
    const fallbackPorts = ['COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6'];
    try {
      const res = await fetchWithTimeout(
        `${this.url}/serial/ports`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
        },
        2000
      );
      if (!res.ok) return fallbackPorts;
      const body = await res.json();
      const ports = Array.isArray(body) ? body : body.ports || body.data;
      return Array.isArray(ports) && ports.length > 0 ? ports : fallbackPorts;
    } catch {
      return fallbackPorts;
    }
  }
}

interface ScreenInfoLike {
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
}

interface ScreenDetailsLike {
  currentScreen: ScreenInfoLike;
  screens: ScreenInfoLike[];
}

interface WindowWithScreenDetails extends Window {
  getScreenDetails?: () => Promise<ScreenDetailsLike>;
}

class HardwareService {
  private client: HardwareBridgeClient;
  private bridgeUrl: string;
  private displayChannel: BroadcastChannel | null = null;

  constructor() {
    this.bridgeUrl = this.readSavedBridgeUrl();
    this.client = new HardwareBridgeClient({ url: this.bridgeUrl });
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.displayChannel = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
      } catch (e) {
        console.warn('BroadcastChannel initialization notice:', e);
      }
    }
  }

  private readSavedBridgeUrl(): string {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('node_print_url')?.trim();
      if (saved) return saved.replace(/\/+$/, '');
    }
    return DEFAULT_BRIDGE_URL;
  }

  setBridgeUrl(url: string) {
    const clean = (url || DEFAULT_BRIDGE_URL).trim().replace(/\/+$/, '') || DEFAULT_BRIDGE_URL;
    this.bridgeUrl = clean;
    this.client = new HardwareBridgeClient({ url: clean });
  }

  getBridgeUrl(): string {
    return this.bridgeUrl;
  }

  async checkBridgeHealth(): Promise<{ online: boolean; printers: string[]; latencyMs: number }> {
    const start = Date.now();
    try {
      const printers = await this.client.listPrinters();
      return {
        online: true,
        printers: printers.map((p) => p.name || 'Thermal Printer'),
        latencyMs: Date.now() - start,
      };
    } catch {
      return {
        online: false,
        printers: [],
        latencyMs: Date.now() - start,
      };
    }
  }

  /**
   * Broadcasts POS state to the secondary graphic display via BroadcastChannel
   * and synchronizes the physical pole display when active.
   */
  updateCustomerDisplay(state: CustomerDisplayState) {
    if (this.displayChannel) {
      try {
        this.displayChannel.postMessage(state);
      } catch (e) {
        console.warn('Customer BroadcastChannel post notice:', e);
      }
    }
    const activeBridgeUrl = this.readSavedBridgeUrl() || this.bridgeUrl;
    poleDisplayService.syncWithCustomerDisplayState(state, activeBridgeUrl).catch((err) => {
      console.warn('Customer pole display update notice:', err);
    });
  }

  async sendPoleDisplayText(line1: string, line2: string): Promise<boolean> {
    const activeBridgeUrl = this.readSavedBridgeUrl() || this.bridgeUrl;
    return await poleDisplayService.sendLines(line1, line2, { bridgeUrl: activeBridgeUrl });
  }

  async sendPolePriceDisplay(
    amount: number | string,
    indicator: PriceDisplayIndicator = 'NONE'
  ): Promise<boolean> {
    const activeBridgeUrl = this.readSavedBridgeUrl() || this.bridgeUrl;
    return await poleDisplayService.sendPriceDisplay(amount, indicator, activeBridgeUrl);
  }

  async sendPoleDiagnosticTest(): Promise<boolean> {
    const activeBridgeUrl = this.readSavedBridgeUrl() || this.bridgeUrl;
    return await poleDisplayService.sendDiagnosticTestFrame(activeBridgeUrl);
  }

  async clearPoleDisplay(): Promise<boolean> {
    const activeBridgeUrl = this.readSavedBridgeUrl() || this.bridgeUrl;
    return await poleDisplayService.clearDisplay(activeBridgeUrl);
  }

  loadPoleDisplayConfig(): PoleDisplayConfig {
    return poleDisplayService.loadConfig();
  }

  getPoleDisplayConfig(): PoleDisplayConfig {
    return poleDisplayService.getConfig();
  }

  savePoleDisplayConfig(config: Partial<PoleDisplayConfig>): PoleDisplayConfig {
    return poleDisplayService.saveConfig(config);
  }

  applySystemDefaults(
    settings: Record<string, string | undefined>,
    options: { force?: boolean } = {}
  ): PoleDisplayConfig {
    return poleDisplayService.applySystemDefaults(settings, options);
  }

  async connectPoleDisplaySerial(baudRate?: number): Promise<boolean> {
    return await poleDisplayService.connectWebSerial(baudRate);
  }

  async disconnectPoleDisplaySerial(): Promise<void> {
    await poleDisplayService.disconnectWebSerial();
  }

  isPoleDisplaySerialConnected(): boolean {
    return poleDisplayService.isWebSerialConnected();
  }

  isWebSerialSupported(): boolean {
    return poleDisplayService.isWebSerialSupported();
  }

  async listSerialPorts(): Promise<string[]> {
    const activeBridgeUrl = this.readSavedBridgeUrl() || this.bridgeUrl;
    if (activeBridgeUrl !== this.bridgeUrl) {
      this.setBridgeUrl(activeBridgeUrl);
    }
    return await this.client.listSerialPorts();
  }

  /**
   * Opens or focuses the secondary customer display window using Window Management API
   * when permitted, falling back to secondary screen coordinate offset.
   */
  async openCustomerDisplayWindow(path = '/customer-display'): Promise<Window | null> {
    if (typeof window === 'undefined') return null;

    let targetLeft = window.screen.availWidth || 1920;
    let targetTop = 0;
    let targetWidth = 1024;
    let targetHeight = 768;

    if ('getScreenDetails' in window) {
      try {
        const winWithScreens = window as WindowWithScreenDetails;
        const screenDetails = await winWithScreens.getScreenDetails?.();
        const secondaryScreen = screenDetails?.screens.find(
          (s) => s !== screenDetails.currentScreen
        );
        if (secondaryScreen) {
          targetLeft = secondaryScreen.availLeft;
          targetTop = secondaryScreen.availTop;
          targetWidth = secondaryScreen.availWidth;
          targetHeight = secondaryScreen.availHeight;
        }
      } catch {
        console.info('Window management permission not granted, using coordinate fallback.');
      }
    }

    const windowFeatures = `left=${targetLeft},top=${targetTop},width=${targetWidth},height=${targetHeight},menubar=no,toolbar=no,location=no,status=no`;
    const win = window.open(path, 'SLMediFlow_Customer_Display', windowFeatures);
    if (win) {
      win.focus();
    }
    return win;
  }
}

export const hardwareService = new HardwareService();

