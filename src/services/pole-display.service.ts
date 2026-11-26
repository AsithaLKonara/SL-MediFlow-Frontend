/**
 * Universal Customer Pole Display & Customer Display Engine
 * Supports 2x20 VFD/LCD Character Pole Displays, Single-Line Price Displays (ESC Q A),
 * and Dual-Screen Graphic Monitors across Local Bridge and Browser WebSerial transports.
 */

import type { CustomerDisplayState } from './hardware.service';

export type PoleDisplayProtocol = 'PRICE_DISPLAY' | 'CD5220' | 'ESCPOS' | 'UTC' | 'AEDEX';
export type PoleDisplayTransport = 'BRIDGE' | 'WEBSERIAL';
export type PoleDisplayMode = 'VFD_2X20' | 'DUAL_SCREEN' | 'BOTH' | 'DISABLED';
export type PriceDisplayIndicator = 'NONE' | 'PRICE' | 'TOTAL' | 'COLLECT' | 'CHANGE';

export interface PoleDisplayConfig {
  enabled: boolean;
  mode: PoleDisplayMode;
  transport: PoleDisplayTransport;
  port: string;
  baudRate: number;
  protocol: PoleDisplayProtocol;
  storeName: string;
  welcomeMessage: string;
  changeDisplayTimeoutSeconds: number;
}

export const DEFAULT_POLE_DISPLAY_CONFIG: PoleDisplayConfig = {
  enabled: true,
  mode: 'BOTH',
  transport: 'BRIDGE',
  port: 'COM3',
  baudRate: 9600,
  protocol: 'CD5220',
  storeName: 'SL MediFlow',
  welcomeMessage: 'WELCOME! THANK YOU',
  changeDisplayTimeoutSeconds: 7,
};

export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:18181';
export const BRIDGE_URL_STORAGE_KEY = 'node_print_url';
export const POLE_DISPLAY_STORAGE_KEY = 'slmediflow_pole_display_config';

const STORAGE_KEY = 'slmediflow_pole_display_config';
const LEGACY_STORAGE_KEY = 'amaz_pos_pole_display_config';
const OLD_LEGACY_STORAGE_KEY = 'xonit_pos_pole_display_config';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa !== 'undefined' ? btoa(binary) : '';
}

function cleanAscii(text: string): string {
  return (text || '').replace(/[^\x20-\x7E]/g, '').trim();
}

export async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface SerialPortLike {
  open(options: {
    baudRate: number;
    dataBits: number;
    stopBits: number;
    parity: string;
    flowControl: string;
  }): Promise<void>;
  close(): Promise<void>;
  writable: WritableStream<Uint8Array>;
}

interface WebSerialNavigator extends Navigator {
  serial?: {
    requestPort(): Promise<SerialPortLike>;
  };
}

export class PoleDisplayService {
  private config: PoleDisplayConfig = { ...DEFAULT_POLE_DISPLAY_CONFIG };
  private serialPort: SerialPortLike | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private isConnected = false;
  private revertTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.loadConfig();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): PoleDisplayConfig => {
    return this.config;
  };

  private emitChange() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  /** Resolves bridge URL from explicit override or saved node_print_url preference. */
  private resolveBridgeUrl(explicitUrl?: string): string {
    const candidate =
      explicitUrl?.trim() ||
      (typeof window !== 'undefined' ? localStorage.getItem('node_print_url')?.trim() : '') ||
      'http://127.0.0.1:18181';
    return candidate.replace(/\/+$/, '');
  }

  loadConfig(): PoleDisplayConfig {
    if (typeof window !== 'undefined') {
      try {
        const stored =
          localStorage.getItem(STORAGE_KEY) ||
          localStorage.getItem(LEGACY_STORAGE_KEY) ||
          localStorage.getItem(OLD_LEGACY_STORAGE_KEY);
        if (stored) {
          this.config = { ...DEFAULT_POLE_DISPLAY_CONFIG, ...JSON.parse(stored) };
        }
      } catch (e) {
        console.warn('Failed to parse stored pole display config:', e);
      }
    }
    return this.getConfig();
  }

  hasLocalConfig(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      localStorage.getItem(STORAGE_KEY) !== null ||
      localStorage.getItem(LEGACY_STORAGE_KEY) !== null ||
      localStorage.getItem(OLD_LEGACY_STORAGE_KEY) !== null
    );
  }

  applySystemDefaults(
    settings: Record<string, string | undefined>,
    options: { force?: boolean } = {}
  ): PoleDisplayConfig {
    if (typeof window !== 'undefined') {
      const hasBridge = Boolean(localStorage.getItem(BRIDGE_URL_STORAGE_KEY));
      if (settings.hardware_bridge_url && (options.force || !hasBridge)) {
        localStorage.setItem(BRIDGE_URL_STORAGE_KEY, settings.hardware_bridge_url);
      }

      if (settings.pole_display_config && (options.force || !this.hasLocalConfig())) {
        try {
          const parsed = JSON.parse(settings.pole_display_config);
          return this.saveConfig(parsed);
        } catch (e) {
          console.warn('Failed to parse system default pole_display_config:', e);
        }
      }
    }
    return this.getConfig();
  }

  saveConfig(newConfig: Partial<PoleDisplayConfig>): PoleDisplayConfig {
    this.config = { ...this.config, ...newConfig };
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
      } catch (e) {
        console.warn('Failed to save pole display config to localStorage:', e);
      }
    }
    this.emitChange();
    return this.getConfig();
  }

  getConfig(): PoleDisplayConfig {
    return { ...this.config };
  }

  isWebSerialSupported(): boolean {
    return typeof window !== 'undefined' && 'serial' in navigator;
  }

  isWebSerialConnected(): boolean {
    return this.isConnected && this.writer !== null;
  }

  /**
   * Connects directly to a COM / USB-to-Serial port via Chrome/Edge WebSerial (8N1).
   */
  async connectWebSerial(customBaudRate?: number): Promise<boolean> {
    if (!this.isWebSerialSupported()) {
      throw new Error('WebSerial API is not supported in this browser. Use Chrome or Edge.');
    }

    try {
      const baudRate = customBaudRate || this.config.baudRate || 9600;
      const serial = (navigator as WebSerialNavigator).serial;
      if (!serial) {
        throw new Error('WebSerial API is unavailable.');
      }
      const port = await serial.requestPort();
      await port.open({
        baudRate,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
        flowControl: 'none',
      });

      this.serialPort = port;
      this.writer = port.writable.getWriter();
      this.isConnected = true;
      this.emitChange();

      if (this.config.protocol === 'PRICE_DISPLAY') {
        await this.sendPriceDisplay('0.00', 'NONE');
      } else {
        const welcome = this.formatIdle(this.config.storeName, this.config.welcomeMessage);
        await this.writeBytesDirect(this.buildBuffer(welcome.line1, welcome.line2));
      }

      return true;
    } catch (err: unknown) {
      this.isConnected = false;
      this.writer = null;
      this.serialPort = null;
      this.emitChange();
      const errName = err instanceof Error ? err.name : '';
      if (errName !== 'NotFoundError') {
        console.error('WebSerial connection error:', err);
      }
      return false;
    }
  }

  async disconnectWebSerial(): Promise<void> {
    try {
      if (this.writer) {
        await this.writer.close();
        this.writer = null;
      }
      if (this.serialPort) {
        await this.serialPort.close();
        this.serialPort = null;
      }
    } catch (e) {
      console.warn('Error closing WebSerial port:', e);
    } finally {
      this.isConnected = false;
      this.emitChange();
    }
  }

  /** Formats printable ASCII text to exact fixed column width. */
  formatLine(text: string, width = 20): string {
    const clean = cleanAscii(text);
    return clean.length > width ? clean.substring(0, width) : clean.padEnd(width, ' ');
  }

  /** Centers text cleanly inside a fixed column width. */
  centerText(text: string, width = 20): string {
    const clean = cleanAscii(text);
    if (clean.length >= width) return clean.substring(0, width);
    const leftPad = Math.floor((width - clean.length) / 2);
    const rightPad = width - clean.length - leftPad;
    return ' '.repeat(leftPad) + clean + ' '.repeat(rightPad);
  }

  /** Builds a left/right two-column line of fixed width. */
  makeTwoColumnLine(left: string, right: string, width = 20): string {
    const cleanRight = cleanAscii(right);
    const availableForLeft = Math.max(0, width - cleanRight.length - 1);
    const cleanLeft = cleanAscii(left).substring(0, availableForLeft);
    const spaces = Math.max(1, width - cleanLeft.length - cleanRight.length);
    return cleanLeft + ' '.repeat(spaces) + cleanRight;
  }

  formatIdle(
    storeName = DEFAULT_POLE_DISPLAY_CONFIG.storeName,
    greeting = DEFAULT_POLE_DISPLAY_CONFIG.welcomeMessage
  ): { line1: string; line2: string } {
    return {
      line1: this.centerText(storeName, 20),
      line2: this.centerText(greeting, 20),
    };
  }

  formatItem(name: string, price: number, qty = 1, subtotal?: number): { line1: string; line2: string } {
    const priceStr = price.toFixed(2);
    const line1 = this.makeTwoColumnLine(name, priceStr, 20);
    const calcSubtotal = subtotal !== undefined ? subtotal : price * qty;
    const line2 = this.makeTwoColumnLine(`QTY:${qty}`, `SUB:${calcSubtotal.toFixed(0)}`, 20);
    return { line1, line2 };
  }

  formatPayment(subtotal: number, totalDue: number): { line1: string; line2: string } {
    return {
      line1: this.makeTwoColumnLine('SUBTOTAL:', `Rs.${subtotal.toLocaleString()}`, 20),
      line2: this.makeTwoColumnLine('TOTAL DUE:', `Rs.${totalDue.toLocaleString()}`, 20),
    };
  }

  formatCompleted(amountPaid: number, changeDue: number): { line1: string; line2: string } {
    return {
      line1: this.makeTwoColumnLine('PAID CASH:', `Rs.${amountPaid.toLocaleString()}`, 20),
      line2: this.makeTwoColumnLine('CHANGE DUE:', `Rs.${changeDue.toLocaleString()}`, 20),
    };
  }

  /** Infers numeric value and indicator lamp for single-line PRICE_DISPLAY protocol. */
  private extractPriceDisplayPayload(line1: string, line2: string): {
    indicator: number;
    amountStr: string;
  } {
    const noCommas = `${line1} ${line2}`.replace(/,/g, '');

    if (/change/i.test(noCommas)) {
      const m = noCommas.match(/\bchange(?:\s+due)?[:\s]+(?:rs\.?\s*)?(\d+(?:\.\d+)?)/i);
      return {
        indicator: 4,
        amountStr: (m && m[1]) || noCommas.match(/-?\d+(?:\.\d+)?/)?.[0] || '0.00',
      };
    }
    if (/\btotal|subtotal|due/i.test(noCommas)) {
      const m =
        noCommas.match(/\btotal(?:\s+due)?[:\s]+(?:rs\.?\s*)?(\d+(?:\.\d+)?)/i) ||
        noCommas.match(/\bsubtotal[:\s]+(?:rs\.?\s*)?(\d+(?:\.\d+)?)/i);
      return {
        indicator: 2,
        amountStr: (m && m[1]) || noCommas.match(/-?\d+(?:\.\d+)?/)?.[0] || '0.00',
      };
    }
    if (/paid|cash|collect/i.test(noCommas)) {
      const m = noCommas.match(/\b(?:paid|cash|collect)[:\s]+(?:rs\.?\s*)?(\d+(?:\.\d+)?)/i);
      return {
        indicator: 3,
        amountStr: (m && m[1]) || noCommas.match(/-?\d+(?:\.\d+)?/)?.[0] || '0.00',
      };
    }
    if (/qty|price|item|\d+\.\d{2}/i.test(noCommas)) {
      const m = noCommas.match(/\b(?:price|sub)?[:\s]+(?:rs\.?\s*)?(\d+(?:\.\d+)?)/i);
      return {
        indicator: 1,
        amountStr: (m && m[1]) || noCommas.match(/-?\d+(?:\.\d+)?/)?.[0] || '0.00',
      };
    }

    const fallbackMatch = noCommas.match(/-?\d+(?:\.\d+)?/);
    return { indicator: 0, amountStr: (fallbackMatch && fallbackMatch[0]) || '0.00' };
  }

  /**
   * Generates protocol binary command bytes for CD5220, ESC/POS, UTC, AEDEX, or PRICE_DISPLAY.
   */
  buildBuffer(line1: string, line2: string, protocol?: PoleDisplayProtocol): Uint8Array {
    const proto = protocol || this.config.protocol || 'CD5220';
    const l1 = this.formatLine(line1, 20);
    const l2 = this.formatLine(line2, 20);
    const encoder = new TextEncoder();
    const parts: number[] = [];

    switch (proto) {
      case 'PRICE_DISPLAY': {
        const { indicator, amountStr } = this.extractPriceDisplayPayload(line1, line2);
        parts.push(0x0c);
        parts.push(0x1b, 0x73, 0x30 + indicator);
        parts.push(0x1b, 0x51, 0x41);
        parts.push(...encoder.encode(amountStr.substring(0, 10)));
        parts.push(0x0d);
        break;
      }

      case 'CD5220': {
        parts.push(0x1b, 0x40, 0x0c);
        parts.push(0x1b, 0x51, 0x41, ...encoder.encode(l1), 0x0d);
        parts.push(0x1b, 0x51, 0x42, ...encoder.encode(l2), 0x0d);
        break;
      }

      case 'ESCPOS': {
        parts.push(0x1b, 0x40, 0x0c);
        parts.push(0x1f, 0x24, 0x01, 0x01, ...encoder.encode(l1));
        parts.push(0x1f, 0x24, 0x01, 0x02, ...encoder.encode(l2));
        break;
      }

      case 'UTC': {
        parts.push(0x0c, 0x0b, ...encoder.encode(l1));
        parts.push(0x1f, 0x42, ...encoder.encode(l2));
        break;
      }

      case 'AEDEX': {
        parts.push(0x21, 0x23, 0x31, ...encoder.encode(l1), 0x0d);
        parts.push(0x21, 0x23, 0x32, ...encoder.encode(l2), 0x0d);
        break;
      }

      default: {
        parts.push(...encoder.encode(`${l1}\r\n${l2}`));
        break;
      }
    }

    return new Uint8Array(parts);
  }

  /**
   * Builds an exact Price Display binary frame:
   * CLR (0x0C) + ESC s <indicator> + ESC Q A <amount> CR
   */
  buildPriceDisplayBuffer(
    amount: number | string,
    indicator: PriceDisplayIndicator = 'NONE'
  ): Uint8Array {
    const encoder = new TextEncoder();
    const indicatorMap: Record<PriceDisplayIndicator, number> = {
      NONE: 0x30,
      PRICE: 0x31,
      TOTAL: 0x32,
      COLLECT: 0x33,
      CHANGE: 0x34,
    };

    let numStr = '0.00';
    if (typeof amount === 'number') {
      numStr = amount.toFixed(2);
    } else {
      const match = (amount || '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
      numStr = match ? match[0] : '0.00';
    }

    return new Uint8Array([
      0x0c,
      0x1b,
      0x73,
      indicatorMap[indicator] ?? 0x30,
      0x1b,
      0x51,
      0x41,
      ...encoder.encode(numStr.substring(0, 10)),
      0x0d,
    ]);
  }

  private isPoleHardwareActive(): boolean {
    return (
      this.config.enabled &&
      this.config.mode !== 'DISABLED' &&
      this.config.mode !== 'DUAL_SCREEN'
    );
  }

  private async writeBytesDirect(bytes: Uint8Array): Promise<boolean> {
    if (!this.writer) return false;
    try {
      await this.writer.write(bytes);
      return true;
    } catch (e) {
      console.warn('Failed to write to WebSerial port:', e);
      return false;
    }
  }

  /**
   * Dispatches encoded command bytes over WebSerial or Local Bridge (/pole-display)
   * with automatic WebSerial fallback when the bridge is offline.
   */
  private async dispatchBytes(
    bytes: Uint8Array,
    metadata: {
      protocol: PoleDisplayProtocol;
      line1?: string;
      line2?: string;
      bridgeUrl?: string;
    }
  ): Promise<boolean> {
    if (!this.isPoleHardwareActive()) {
      return true;
    }

    if (this.config.transport === 'WEBSERIAL') {
      return await this.writeBytesDirect(bytes);
    }

    try {
      const url = this.resolveBridgeUrl(metadata.bridgeUrl);
      const res = await fetchWithTimeout(
        `${url}/pole-display`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            port: this.config.port,
            baudRate: this.config.baudRate,
            protocol: metadata.protocol,
            ...(metadata.line1 !== undefined ? { line1: metadata.line1 } : {}),
            ...(metadata.line2 !== undefined ? { line2: metadata.line2 } : {}),
            data: bytesToBase64(bytes),
          }),
        },
        3000
      );
      return res.ok;
    } catch {
      if (this.isWebSerialConnected()) {
        return await this.writeBytesDirect(bytes);
      }
      return false;
    }
  }

  /** Dispatches 2x20 character lines using configured protocol and transport. */
  async sendLines(
    line1: string,
    line2: string,
    options: { bridgeUrl?: string; customProtocol?: PoleDisplayProtocol } = {}
  ): Promise<boolean> {
    const protocol = options.customProtocol || this.config.protocol;
    const bytes = this.buildBuffer(line1, line2, protocol);
    return await this.dispatchBytes(bytes, {
      protocol,
      line1,
      line2,
      bridgeUrl: options.bridgeUrl,
    });
  }

  /** Dispatches single-line LED/VFD price and indicator lamp frame. */
  async sendPriceDisplay(
    amount: number | string,
    indicator: PriceDisplayIndicator = 'NONE',
    bridgeUrl?: string
  ): Promise<boolean> {
    const bytes = this.buildPriceDisplayBuffer(amount, indicator);
    return await this.dispatchBytes(bytes, {
      protocol: 'PRICE_DISPLAY',
      bridgeUrl,
    });
  }

  /** Dispatches a diagnostic test frame for active protocol verification. */
  async sendDiagnosticTestFrame(bridgeUrl?: string): Promise<boolean> {
    if (this.config.protocol === 'PRICE_DISPLAY') {
      return await this.sendPriceDisplay('8888.88', 'PRICE', bridgeUrl);
    }
    const welcome = this.formatIdle(this.config.storeName, 'DISPLAY TEST OK');
    return await this.sendLines(welcome.line1, welcome.line2, { bridgeUrl });
  }

  /** Clears the physical pole display screen (or resets to 0.00 on price displays). */
  async clearDisplay(bridgeUrl?: string): Promise<boolean> {
    if (this.config.protocol === 'PRICE_DISPLAY') {
      return await this.sendPriceDisplay('0.00', 'NONE', bridgeUrl);
    }
    return await this.sendLines('                    ', '                    ', { bridgeUrl });
  }

  private scheduleAutoRevert(bridgeUrl: string | undefined, callback: () => Promise<void>) {
    const timeoutMs = (this.config.changeDisplayTimeoutSeconds || 7) * 1000;
    this.revertTimer = setTimeout(() => {
      callback().catch((e) => console.warn('Pole display auto-revert error:', e));
    }, timeoutMs);
  }

  /**
   * Synchronizes the physical pole display with POS checkout lifecycle states.
   */
  async syncWithCustomerDisplayState(
    state: CustomerDisplayState,
    bridgeUrl?: string
  ): Promise<void> {
    if (this.revertTimer) {
      clearTimeout(this.revertTimer);
      this.revertTimer = null;
    }

    if (!this.isPoleHardwareActive()) {
      return;
    }

    if (this.config.protocol === 'PRICE_DISPLAY') {
      switch (state.status) {
        case 'IDLE':
          await this.sendPriceDisplay('0.00', 'NONE', bridgeUrl);
          break;
        case 'SCANNING': {
          const price = state.lastScannedItem ? state.lastScannedItem.priceLkr : state.subtotalLkr;
          await this.sendPriceDisplay(price, 'PRICE', bridgeUrl);
          break;
        }
        case 'PAYMENT':
          await this.sendPriceDisplay(state.totalLkr, 'TOTAL', bridgeUrl);
          break;
        case 'COMPLETED': {
          const change = state.changeDueLkr || 0;
          if (change > 0) {
            await this.sendPriceDisplay(change, 'CHANGE', bridgeUrl);
          } else {
            await this.sendPriceDisplay(state.amountPaidLkr || state.totalLkr, 'COLLECT', bridgeUrl);
          }
          this.scheduleAutoRevert(bridgeUrl, async () => {
            await this.sendPriceDisplay('0.00', 'NONE', bridgeUrl);
          });
          break;
        }
      }
      return;
    }

    switch (state.status) {
      case 'IDLE': {
        const idle = this.formatIdle(
          state.storeName || this.config.storeName,
          this.config.welcomeMessage
        );
        await this.sendLines(idle.line1, idle.line2, { bridgeUrl });
        break;
      }
      case 'SCANNING': {
        if (state.lastScannedItem) {
          const item = this.formatItem(
            state.lastScannedItem.name,
            state.lastScannedItem.priceLkr,
            state.lastScannedItem.qty,
            state.subtotalLkr
          );
          await this.sendLines(item.line1, item.line2, { bridgeUrl });
        } else {
          const line1 = this.makeTwoColumnLine('ITEMS IN CART:', `${state.itemCount}`, 20);
          const line2 = this.makeTwoColumnLine('SUBTOTAL:', `Rs.${state.subtotalLkr.toFixed(0)}`, 20);
          await this.sendLines(line1, line2, { bridgeUrl });
        }
        break;
      }
      case 'PAYMENT': {
        const payment = this.formatPayment(state.subtotalLkr, state.totalLkr);
        await this.sendLines(payment.line1, payment.line2, { bridgeUrl });
        break;
      }
      case 'COMPLETED': {
        const completed = this.formatCompleted(
          state.amountPaidLkr || state.totalLkr,
          state.changeDueLkr || 0
        );
        await this.sendLines(completed.line1, completed.line2, { bridgeUrl });

        this.scheduleAutoRevert(bridgeUrl, async () => {
          const idle = this.formatIdle(
            state.storeName || this.config.storeName,
            this.config.welcomeMessage
          );
          await this.sendLines(idle.line1, idle.line2, { bridgeUrl });
        });
        break;
      }
    }
  }
}

export const poleDisplayService = new PoleDisplayService();

