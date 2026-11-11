'use client';

import React, { useEffect, useState } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import {
  Tv,
  Terminal,
  RefreshCw,
  Monitor,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Usb,
} from 'lucide-react';
import { useHardware } from '@/hooks/useHardware';
import type {
  PoleDisplayMode,
  PoleDisplayProtocol,
  PoleDisplayConfig,
  PriceDisplayIndicator,
} from '@/services/pole-display.service';
import { cn } from '@/lib/utils';

interface CustomerDisplaySettingsCardProps {
  bridgeUrl?: string;
}

const DISPLAY_MODES: Array<{ id: PoleDisplayMode; label: string }> = [
  { id: 'BOTH', label: 'Both (Pole + Screen)' },
  { id: 'VFD_2X20', label: '2x20 VFD/LCD Pole' },
  { id: 'DUAL_SCREEN', label: 'Dual Screen Only' },
  { id: 'DISABLED', label: 'Disabled' },
];

const BAUD_RATES = [2400, 4800, 9600, 19200, 38400, 115200];

const PRICE_INDICATORS: Array<{
  indicator: PriceDisplayIndicator;
  label: string;
}> = [
  { indicator: 'PRICE', label: 'Price (ESC s 1)' },
  { indicator: 'TOTAL', label: 'Total (ESC s 2)' },
  { indicator: 'COLLECT', label: 'Collect (ESC s 3)' },
  { indicator: 'CHANGE', label: 'Change (ESC s 4)' },
];

export function CustomerDisplaySettingsCard({
  bridgeUrl,
}: CustomerDisplaySettingsCardProps) {
  const {
    launchCustomerDisplay,
    poleConfig,
    updatePoleConfig,
    isPoleSerialConnected,
    connectPoleSerial,
    disconnectPoleSerial,
    availablePorts,
    refreshSerialPorts,
    testPoleScreen,
    sendPolePrice,
    sendDiagnosticTest,
    clearPole,
    isWebSerialSupported,
    setBridgeUrl,
  } = useHardware();

  const [poleTestLoading, setPoleTestLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [customTestAmount, setCustomTestAmount] = useState('2750.00');
  const [showPortHelp, setShowPortHelp] = useState(false);

  useEffect(() => {
    if (bridgeUrl && bridgeUrl.trim()) {
      setBridgeUrl(bridgeUrl);
    }
  }, [bridgeUrl, setBridgeUrl]);

  const handleFeedback = (ok: boolean, successText: string, failText: string) => {
    const text = ok ? successText : failText;
    setFeedbackMsg({ ok, text });
    if (ok) {
      toast.success(successText);
    } else {
      toast.error(failText);
    }
  };

  const runPoleAction = async (
    action: () => Promise<boolean>,
    successText: string,
    failText = 'Send failed. Verify Bridge URL or connect COM port.'
  ) => {
    setPoleTestLoading(true);
    try {
      const ok = await action();
      handleFeedback(ok, successText, failText);
    } finally {
      setPoleTestLoading(false);
    }
  };

  const showPoleHardwareConfig =
    poleConfig.mode === 'VFD_2X20' || poleConfig.mode === 'BOTH';
  const showDualScreenConfig =
    poleConfig.mode === 'DUAL_SCREEN' || poleConfig.mode === 'BOTH';

  return (
    <Card id="card-customer-pole-display">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Tv className="w-5 h-5 text-purple-500" />
            Customer Display &amp; Pole Display Suite
          </CardTitle>
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-muted border border-border text-muted-foreground font-mono">
            Windows 7 &amp; 10 • VFD • LCD • USB
          </span>
        </div>
        <CardDescription>
          Configure 2x20 VFD/LCD character pole displays, single-line price displays (ESC Q A), and dual-screen patient/POS customer monitors.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Hardware Output Mode Selector */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-muted-foreground">
            Display Output Mode
          </Label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {DISPLAY_MODES.map((m) => (
              <button
                key={m.id}
                id={`btn-pole-mode-${m.id}`}
                type="button"
                onClick={() => updatePoleConfig({ mode: m.id, enabled: m.id !== 'DISABLED' })}
                className={cn(
                  'py-2 px-3 rounded-lg text-xs font-medium border transition-colors text-center cursor-pointer',
                  poleConfig.mode === m.id
                    ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/40'
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* 2x20 VFD & Price Pole Display Settings */}
        {showPoleHardwareConfig && (
          <div className="p-4 rounded-xl bg-muted/30 border border-border space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span className="text-xs font-bold text-foreground">
                  Character / Price Pole Display (Serial / USB)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  id="btn-pole-transport-BRIDGE"
                  type="button"
                  onClick={() => updatePoleConfig({ transport: 'BRIDGE' })}
                  className={cn(
                    'px-2.5 py-1 rounded-md font-mono text-[11px] border transition-colors cursor-pointer',
                    poleConfig.transport === 'BRIDGE'
                      ? 'bg-cyan-600 text-white border-cyan-600 shadow-sm'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground'
                  )}
                  title="Silent zero-click local hardware bridge (POST /pole-display)"
                >
                  Local Bridge
                </button>
                <button
                  id="btn-pole-transport-WEBSERIAL"
                  type="button"
                  onClick={() => updatePoleConfig({ transport: 'WEBSERIAL' })}
                  className={cn(
                    'px-2.5 py-1 rounded-md font-mono text-[11px] border transition-colors cursor-pointer',
                    poleConfig.transport === 'WEBSERIAL'
                      ? 'bg-cyan-600 text-white border-cyan-600 shadow-sm'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground'
                  )}
                  title="Direct browser WebSerial COM port connection (Chrome / Edge)"
                >
                  WebSerial
                </button>
              </div>
            </div>

            {/* Port / Baud / Protocol Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
              <div className="space-y-1.5 sm:col-span-3">
                <div className="flex items-center justify-between">
                  <Label htmlFor="select-pole-port" className="text-xs text-muted-foreground">
                    COM Port
                  </Label>
                  <button
                    id="btn-refresh-serial-ports"
                    type="button"
                    onClick={() => refreshSerialPorts()}
                    className="text-muted-foreground hover:text-foreground cursor-pointer p-0.5"
                    title="Scan serial ports from bridge"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                </div>
                <select
                  id="select-pole-port"
                  value={poleConfig.port}
                  onChange={(e) => updatePoleConfig({ port: e.target.value })}
                  className="w-full h-9 bg-background border border-input rounded-lg pl-2.5 pr-7 text-xs text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-ring truncate"
                >
                  {availablePorts.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="select-pole-baud" className="text-xs text-muted-foreground">
                  Baud Rate
                </Label>
                <select
                  id="select-pole-baud"
                  value={poleConfig.baudRate}
                  onChange={(e) =>
                    updatePoleConfig({ baudRate: parseInt(e.target.value, 10) })
                  }
                  className="w-full h-9 bg-background border border-input rounded-lg pl-2.5 pr-7 text-xs text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-ring truncate"
                >
                  {BAUD_RATES.map((b) => (
                    <option key={b} value={b}>
                      {b} bps
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-6">
                <Label htmlFor="select-pole-protocol" className="text-xs text-muted-foreground">
                  Command Protocol
                </Label>
                <select
                  id="select-pole-protocol"
                  value={poleConfig.protocol}
                  onChange={(e) => {
                    const newProto = e.target.value as PoleDisplayProtocol;
                    const updates: Partial<PoleDisplayConfig> = { protocol: newProto };
                    if (newProto === 'PRICE_DISPLAY' && poleConfig.baudRate !== 2400) {
                      updates.baudRate = 2400;
                    }
                    updatePoleConfig(updates);
                  }}
                  className="w-full h-9 bg-background border border-input rounded-lg pl-2.5 pr-7 text-xs text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-ring truncate"
                >
                  <option value="PRICE_DISPLAY">
                    Price Display (ESC Q A) - LED8
                  </option>
                  <option value="CD5220">CD5220 (Posiflex &amp; Generic 2x20)</option>
                  <option value="ESCPOS">ESC/POS (Epson DM-D 2x20)</option>
                  <option value="UTC">UTC Standard / Enhanced</option>
                  <option value="AEDEX">AEDEX Standard</option>
                </select>
              </div>
            </div>

            {/* Greeting & Revert Delay Customization */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="space-y-1.5">
                <Label htmlFor="input-pole-store-name" className="text-xs text-muted-foreground">
                  Display Header (20 chars)
                </Label>
                <Input
                  id="input-pole-store-name"
                  value={poleConfig.storeName}
                  maxLength={20}
                  onChange={(e) => updatePoleConfig({ storeName: e.target.value })}
                  placeholder="AMAZ HOSPITAL"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="input-pole-welcome-msg" className="text-xs text-muted-foreground">
                  Idle Welcome Message
                </Label>
                <Input
                  id="input-pole-welcome-msg"
                  value={poleConfig.welcomeMessage}
                  maxLength={20}
                  onChange={(e) => updatePoleConfig({ welcomeMessage: e.target.value })}
                  placeholder="WELCOME! PLEASE PAY"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="input-pole-timeout" className="text-xs text-muted-foreground">
                  Auto-Revert Delay (sec)
                </Label>
                <Input
                  id="input-pole-timeout"
                  type="number"
                  min={1}
                  max={60}
                  value={poleConfig.changeDisplayTimeoutSeconds}
                  onChange={(e) =>
                    updatePoleConfig({
                      changeDisplayTimeoutSeconds: Math.max(
                        1,
                        parseInt(e.target.value || '7', 10) || 7
                      ),
                    })
                  }
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            {/* Price Display Recommendation Banner */}
            {poleConfig.protocol === 'PRICE_DISPLAY' && (
              <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-cyan-700 dark:text-cyan-300">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Price Display (ESC Q A):</span>
                  <span>Single-line numeric LED/VFD. Recommended speed: 2400 baud.</span>
                </div>
                {poleConfig.baudRate !== 2400 && (
                  <button
                    id="btn-set-2400-baud"
                    type="button"
                    onClick={() => updatePoleConfig({ baudRate: 2400 })}
                    className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-[11px] cursor-pointer"
                  >
                    Set to 2400 baud
                  </button>
                )}
              </div>
            )}

            {/* Auto-Detect / Diagnostic Test Frame Banner */}
            <div className="p-3 rounded-lg bg-background border border-border flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-semibold text-foreground">
                  Auto-detect / Send Diagnostic Test Frame
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Sends a diagnostic frame (<code>8888.88</code> or Welcome text) to the active port.
                </p>
              </div>
              <Button
                id="btn-pole-test-frame"
                type="button"
                size="sm"
                onClick={() =>
                  runPoleAction(
                    sendDiagnosticTest,
                    'Test frame dispatched! Check the pole display screen.',
                    'Test frame failed. Check Bridge service or connect COM port.'
                  )
                }
                disabled={poleTestLoading}
                className="bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs shrink-0"
              >
                {poleTestLoading ? 'Sending...' : 'Send Test Frame'}
              </Button>
            </div>

            {/* WebSerial Connection Box */}
            {poleConfig.transport === 'WEBSERIAL' && (
              <div className="p-3 rounded-lg bg-background border border-border flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <Usb className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  <div
                    className={cn(
                      'w-2.5 h-2.5 rounded-full',
                      isPoleSerialConnected
                        ? 'bg-emerald-500 animate-pulse'
                        : 'bg-muted-foreground/40'
                    )}
                  />
                  <span className="text-muted-foreground">
                    {!isWebSerialSupported
                      ? 'WebSerial requires Chrome or Microsoft Edge over HTTPS/localhost.'
                      : isPoleSerialConnected
                      ? 'WebSerial Port Active (Direct Connection)'
                      : 'Port Not Open. Click to grant browser COM port access.'}
                  </span>
                </div>

                {isPoleSerialConnected ? (
                  <Button
                    id="btn-pole-disconnect-serial"
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={disconnectPoleSerial}
                    className="border-rose-500/40 text-rose-600 hover:bg-rose-500/10"
                  >
                    Disconnect Port
                  </Button>
                ) : (
                  <Button
                    id="btn-pole-connect-serial"
                    type="button"
                    size="sm"
                    onClick={connectPoleSerial}
                    disabled={!isWebSerialSupported}
                    className="bg-cyan-600 hover:bg-cyan-500 text-white"
                  >
                    Connect COM Port
                  </Button>
                )}
              </div>
            )}

            {/* Direct Numeric Test (ESC Q A) */}
            <div className="p-3 rounded-lg bg-background border border-border space-y-2">
              <span className="text-[11px] font-semibold text-muted-foreground block">
                Direct Numeric &amp; Lamp Test (ESC Q A)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="input-pole-test-amount"
                  type="text"
                  value={customTestAmount}
                  onChange={(e) => setCustomTestAmount(e.target.value)}
                  placeholder="e.g. 2750.00"
                  className="w-32 h-8 text-xs font-mono font-bold"
                />
                {PRICE_INDICATORS.map(({ indicator, label }) => (
                  <Button
                    key={indicator}
                    id={`btn-pole-lamp-${indicator}`}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={poleTestLoading}
                    onClick={() =>
                      runPoleAction(
                        () => sendPolePrice(customTestAmount, indicator),
                        `Sent ${indicator} amount Rs.${customTestAmount} to display.`
                      )
                    }
                    className="h-8 text-[11px]"
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Preset Diagnostic Workflows */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-muted-foreground block">
                Pole Display Preset Workflows
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <Button
                  id="btn-pole-preset-welcome"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={poleTestLoading}
                  onClick={() =>
                    runPoleAction(
                      () => testPoleScreen('welcome'),
                      'Welcome screen dispatched to pole display.'
                    )
                  }
                  className="text-[11px] h-8"
                >
                  {poleConfig.protocol === 'PRICE_DISPLAY' ? 'Test 8888.88' : 'Test Welcome'}
                </Button>
                <Button
                  id="btn-pole-preset-item"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={poleTestLoading}
                  onClick={() =>
                    runPoleAction(
                      () => testPoleScreen('item'),
                      'Item scan frame dispatched to pole display.'
                    )
                  }
                  className="text-[11px] h-8"
                >
                  Test Item Scan
                </Button>
                <Button
                  id="btn-pole-preset-payment"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={poleTestLoading}
                  onClick={() =>
                    runPoleAction(
                      () => testPoleScreen('payment'),
                      'Payment total dispatched to pole display.'
                    )
                  }
                  className="text-[11px] h-8"
                >
                  Test Total Due
                </Button>
                <Button
                  id="btn-pole-preset-completed"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={poleTestLoading}
                  onClick={() =>
                    runPoleAction(
                      () => testPoleScreen('completed'),
                      'Change due frame dispatched to pole display.'
                    )
                  }
                  className="text-[11px] h-8"
                >
                  Test Change
                </Button>
                <Button
                  id="btn-pole-preset-clear"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={poleTestLoading}
                  onClick={() =>
                    runPoleAction(clearPole, 'Pole display cleared.', 'Failed to clear pole display.')
                  }
                  className="text-[11px] h-8 text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/10 col-span-2 sm:col-span-1"
                >
                  Clear Screen
                </Button>
              </div>
            </div>

            {feedbackMsg && (
              <div
                id="pole-display-feedback"
                className={cn(
                  'p-2.5 rounded-lg border text-xs flex items-center gap-2',
                  feedbackMsg.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                )}
              >
                {feedbackMsg.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{feedbackMsg.text}</span>
              </div>
            )}

            {/* Troubleshooting Accordion */}
            <div className="border border-border rounded-lg overflow-hidden bg-background">
              <button
                id="btn-pole-troubleshooting"
                type="button"
                onClick={() => setShowPortHelp((prev) => !prev)}
                className="w-full px-3 py-2 text-left text-xs font-semibold text-muted-foreground hover:text-foreground flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  {showPortHelp ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  &quot;Failed to open serial port&quot; — what to check
                </span>
                <span className="text-[10px] text-primary">
                  {showPortHelp ? 'Hide' : 'Show Help'}
                </span>
              </button>
              {showPortHelp && (
                <div className="px-3 pb-3 pt-2 text-[11px] text-muted-foreground space-y-1.5 border-t border-border bg-muted/20">
                  <p>
                    1. <strong>Close other POS software:</strong> Serial COM ports are exclusive — if another utility holds the port, Windows blocks access.
                  </p>
                  <p>
                    2. <strong>Baud Rate:</strong> Single-line LED/VFD price displays usually run at <strong>2400 baud</strong>. 2x20 VFD displays typically use <strong>9600 baud</strong>.
                  </p>
                  <p>
                    3. <strong>Device Manager:</strong> Check Windows Device Manager under <em>Ports (COM &amp; LPT)</em> to verify the assigned port number.
                  </p>
                  <p>
                    4. <strong>Browser:</strong> WebSerial requires Chrome or Microsoft Edge over HTTPS or localhost.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Dual-Screen Secondary Monitor Launcher */}
        {showDualScreenConfig && (
          <div className="p-4 rounded-xl bg-muted/30 border border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 text-foreground">
                <Monitor className="w-4 h-4 text-purple-500 shrink-0" />
                <span className="text-xs font-bold">Secondary Customer LCD Monitor</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Opens the full-color patient &amp; billing display on an extended monitor using the Window Management API.
              </p>
            </div>

            <Button
              id="btn-launch-customer-display"
              type="button"
              onClick={() => launchCustomerDisplay('/customer-display')}
              className="bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold gap-1.5 shadow-sm shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Launch Secondary Screen
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

