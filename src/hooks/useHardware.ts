'use client';

import { useState, useCallback, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import {
  hardwareService,
  type CustomerDisplayState,
} from '@/services/hardware.service';
import {
  poleDisplayService,
  DEFAULT_POLE_DISPLAY_CONFIG,
  type PoleDisplayConfig,
  type PriceDisplayIndicator,
} from '@/services/pole-display.service';

const emptySubscribe = () => () => {};

export function useHardware() {
  const poleConfig = useSyncExternalStore(
    poleDisplayService.subscribe,
    poleDisplayService.getSnapshot,
    () => DEFAULT_POLE_DISPLAY_CONFIG
  );

  const isPoleSerialConnected = useSyncExternalStore(
    poleDisplayService.subscribe,
    () => poleDisplayService.isWebSerialConnected(),
    () => false
  );

  const isWebSerialSupported = useSyncExternalStore(
    emptySubscribe,
    () => hardwareService.isWebSerialSupported(),
    () => false
  );

  const [availablePorts, setAvailablePorts] = useState<string[]>([
    'COM1',
    'COM2',
    'COM3',
    'COM4',
    'COM5',
    'COM6',
  ]);

  const [bridgeStatus, setBridgeStatus] = useState<{
    online: boolean;
    printers: string[];
    latencyMs: number;
    checking: boolean;
  }>({
    online: false,
    printers: [],
    latencyMs: 0,
    checking: true,
  });

  const refreshBridge = useCallback(async () => {
    setBridgeStatus((prev) => ({ ...prev, checking: true }));
    const health = await hardwareService.checkBridgeHealth();
    setBridgeStatus({
      online: health.online,
      printers: health.printers,
      latencyMs: health.latencyMs,
      checking: false,
    });
  }, []);

  const reloadPoleConfig = useCallback(() => {
    const loaded = poleDisplayService.loadConfig();
    return loaded;
  }, []);

  const broadcastDisplay = useCallback((state: CustomerDisplayState) => {
    hardwareService.updateCustomerDisplay(state);
  }, []);

  const launchCustomerDisplay = useCallback(async (path = '/customer-display') => {
    return await hardwareService.openCustomerDisplayWindow(path);
  }, []);

  const updatePoleConfig = useCallback((newCfg: Partial<PoleDisplayConfig>) => {
    return hardwareService.savePoleDisplayConfig(newCfg);
  }, []);

  const setBridgeUrl = useCallback((url: string) => {
    hardwareService.setBridgeUrl(url);
  }, []);

  const refreshSerialPorts = useCallback(async () => {
    const ports = await hardwareService.listSerialPorts();
    if (ports && ports.length > 0) {
      setAvailablePorts(ports);
    }
    return ports;
  }, []);

  const connectPoleSerial = useCallback(async (): Promise<boolean> => {
    try {
      const ok = await hardwareService.connectPoleDisplaySerial(poleConfig.baudRate);
      if (ok) {
        toast.success('Connected to pole display COM port via WebSerial.');
      }
      return ok;
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to connect to pole display COM port.';
      toast.error(msg);
      return false;
    }
  }, [poleConfig.baudRate]);

  const disconnectPoleSerial = useCallback(async () => {
    await hardwareService.disconnectPoleDisplaySerial();
  }, []);

  const sendPoleText = useCallback(async (line1: string, line2: string): Promise<boolean> => {
    return await hardwareService.sendPoleDisplayText(line1, line2);
  }, []);

  const clearPole = useCallback(async (): Promise<boolean> => {
    return await hardwareService.clearPoleDisplay();
  }, []);

  const sendPolePrice = useCallback(
    async (
      amount: number | string,
      indicator: PriceDisplayIndicator = 'NONE'
    ): Promise<boolean> => {
      return await hardwareService.sendPolePriceDisplay(amount, indicator);
    },
    []
  );

  const sendDiagnosticTest = useCallback(async (): Promise<boolean> => {
    return await hardwareService.sendPoleDiagnosticTest();
  }, []);

  const testPoleScreen = useCallback(
    async (mode: 'welcome' | 'item' | 'payment' | 'completed'): Promise<boolean> => {
      if (poleConfig.protocol === 'PRICE_DISPLAY') {
        switch (mode) {
          case 'welcome':
            return await sendPolePrice('8888.88', 'NONE');
          case 'item':
            return await sendPolePrice('750.00', 'PRICE');
          case 'payment':
            return await sendPolePrice('2200.00', 'TOTAL');
          case 'completed':
            return await sendPolePrice('2800.00', 'CHANGE');
        }
      }

      switch (mode) {
        case 'welcome': {
          const welcome = poleDisplayService.formatIdle(
            poleConfig.storeName || DEFAULT_POLE_DISPLAY_CONFIG.storeName,
            poleConfig.welcomeMessage || DEFAULT_POLE_DISPLAY_CONFIG.welcomeMessage
          );
          return await sendPoleText(welcome.line1, welcome.line2);
        }
        case 'item': {
          const item = poleDisplayService.formatItem('OPD Consultation', 750.0, 2, 1500.0);
          return await sendPoleText(item.line1, item.line2);
        }
        case 'payment': {
          const pay = poleDisplayService.formatPayment(2450, 2200);
          return await sendPoleText(pay.line1, pay.line2);
        }
        case 'completed': {
          const done = poleDisplayService.formatCompleted(5000, 2800);
          return await sendPoleText(done.line1, done.line2);
        }
      }
    },
    [poleConfig, sendPoleText, sendPolePrice]
  );

  return {
    bridgeStatus,
    refreshBridge,
    reloadPoleConfig,
    broadcastDisplay,
    launchCustomerDisplay,
    poleConfig,
    updatePoleConfig,
    isPoleSerialConnected,
    connectPoleSerial,
    disconnectPoleSerial,
    availablePorts,
    refreshSerialPorts,
    sendPoleText,
    sendPolePrice,
    sendDiagnosticTest,
    clearPole,
    testPoleScreen,
    isWebSerialSupported,
    setBridgeUrl,
  };
}

