'use client';

import { useCallback, useEffect } from 'react';
import { poleDisplayService } from '@/services/pole-display.service';
import { hardwareService } from '@/services/hardware.service';

export function usePoleDisplay(enabled: boolean = true) {
  useEffect(() => {
    if (typeof window !== 'undefined') {
      poleDisplayService.loadConfig();
      const savedBridge = localStorage.getItem('node_print_url');
      if (savedBridge) {
        hardwareService.setBridgeUrl(savedBridge);
      }
    }
  }, [enabled]);

  const showAmount = useCallback(
    async (amount: number, label: string = 'TOTAL DUE:') => {
      if (!enabled) return;
      try {
        const cfg = poleDisplayService.loadConfig();
        if (cfg.protocol === 'PRICE_DISPLAY') {
          await poleDisplayService.sendPriceDisplay(amount, 'TOTAL');
          return;
        }
        const formatted = poleDisplayService.makeTwoColumnLine(
          label,
          `Rs.${amount.toLocaleString()}`,
          20
        );
        await poleDisplayService.sendLines(formatted, poleDisplayService.centerText('PLEASE PAY', 20));
      } catch {
        // Silently ignore if bridge / serial device is offline
      }
    },
    [enabled]
  );

  const clearDisplay = useCallback(async () => {
    if (!enabled) return;
    try {
      await poleDisplayService.clearDisplay();
    } catch {
      // Silently ignore
    }
  }, [enabled]);

  return {
    showAmount,
    clearDisplay,
  };
}
