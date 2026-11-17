"use client";

import { useCartSync } from "../frontdesk/hooks/useCartSync";
import { ShoppingBag, BellRing, Receipt, Maximize, CheckCircle2 } from "lucide-react";
import Image from "next/image";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  CUSTOMER_DISPLAY_CHANNEL,
  type CustomerDisplayState,
} from "@/services/hardware.service";

import { useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";

export default function CustomerDisplayPage() {
  const { state } = useCartSync(false); // Receiver
  const [broadcastState, setBroadcastState] = useState<CustomerDisplayState | null>(null);
  const [mounted, setMounted] = useState(false);
  const [calledTokens, setCalledTokens] = useState<{ id: string; number: string; doctor: string; room?: string; specialty?: string }[]>([]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  useEffect(() => {
    setMounted(true);

    const socket: Socket = io(process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:5000');
    
    socket.on("TOKEN_STATUS_UPDATED", (data) => {
      if (data?.status === "IN_PROGRESS") {
        setCalledTokens(prev => {
          const newToken = {
            id: data.id,
            number: String(data.tokenNumber).padStart(2, '0'),
            doctor: data.User?.fullName || "Doctor",
            room: data.User?.roomNumber || "No Room",
            specialty: data.User?.specialty || "OPD"
          };
          
          // Play an announcement sound
          try {
            const audio = new Audio('/bell.mp3');
            audio.play().catch(e => console.log("Audio play blocked by browser", e));
          } catch (e) {}

          // Remove duplicates and keep only last 4
          const filtered = prev.filter(t => t.id !== newToken.id);
          return [newToken, ...filtered].slice(0, 4);
        });
      }
    });

    let channel: BroadcastChannel | null = null;
    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      channel = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
      channel.onmessage = (event: MessageEvent<CustomerDisplayState>) => {
        if (event.data) {
          setBroadcastState(event.data);
        }
      };
    }

    return () => {
      channel?.close();
      socket.disconnect();
    };
  }, []);

  if (!mounted) {
    return <div className="flex h-screen w-full bg-background flex-col items-center justify-center text-muted-foreground">Loading Display...</div>;
  }

  const displayCart = broadcastState?.cart ?? state.cart;
  const displaySubtotal = broadcastState ? broadcastState.subtotalLkr : state.subtotal;
  const displayDiscount = broadcastState ? broadcastState.discountLkr : (state.discountAmount || 0);
  const displayDiscountLabel = broadcastState?.discountLabel || state.discountLabel || "Discount";
  const displayTotal = broadcastState ? broadcastState.totalLkr : state.total;
  const activePaymentMethod = broadcastState?.paymentMethod ?? state.checkout?.method ?? null;
  const isPayingQrOrBank =
    (broadcastState?.status === "PAYMENT" || state.checkout?.status === "PAYING") &&
    (activePaymentMethod === "BANK" || activePaymentMethod === "QR");

  return (
    <div className="flex flex-col lg:flex-row min-h-screen w-full lg:h-screen lg:overflow-hidden">
      {/* Left Side: Tokens / Announcements */}
      <div className="w-full lg:w-1/2 min-h-[40vh] lg:h-full bg-secondary/10 border-b lg:border-b-0 lg:border-r border-border p-4 lg:p-4 xl:p-8 flex flex-col items-center justify-center relative">
        <div className="absolute top-3 left-3 sm:top-4 sm:left-4 lg:top-4 lg:left-4 xl:top-8 xl:left-8 flex items-center gap-2 sm:gap-3">
          <div className="w-10 h-10 sm:w-12 sm:h-12 bg-secondary rounded-xl flex items-center justify-center">
            <BellRing className="w-5 h-5 sm:w-6 sm:h-6 text-primary-foreground" />
          </div>
          <h2 className="text-lg sm:text-xl xl:text-2xl font-bold text-secondary">Now Serving</h2>
        </div>

        <button 
          onClick={toggleFullscreen}
          className="absolute top-3 right-3 sm:top-4 sm:right-4 lg:top-4 lg:right-4 xl:top-8 xl:right-8 w-10 h-10 sm:w-12 sm:h-12 bg-secondary/20 hover:bg-secondary/40 rounded-xl flex items-center justify-center transition-colors"
          title="Toggle Fullscreen"
        >
          <Maximize className="w-5 h-5 sm:w-6 sm:h-6 text-secondary" />
        </button>

        {calledTokens.length > 0 ? (
          <div className="w-full flex flex-col items-center animate-in zoom-in duration-500 pt-12 sm:pt-14 lg:pt-8">
            {/* Latest Called Token */}
            <div className="text-center bg-primary/5 p-4 sm:p-6 lg:p-4 xl:p-8 rounded-2xl lg:rounded-3xl border border-primary/20 w-full mb-3 sm:mb-5">
              <p className="text-base sm:text-xl lg:text-lg xl:text-2xl text-primary font-bold uppercase tracking-widest mb-2 sm:mb-4">
                {calledTokens[0].specialty}
              </p>
              <h1 className="text-6xl sm:text-7xl md:text-8xl lg:text-[75px] xl:text-[110px] 2xl:text-[130px] font-black text-foreground tracking-tighter leading-none mb-3 sm:mb-6">
                {calledTokens[0].number}
              </h1>
              <p className="text-lg sm:text-2xl md:text-3xl text-muted-foreground font-medium mb-1 sm:mb-2">
                {calledTokens[0].doctor}
              </p>
              <p className="text-base sm:text-xl md:text-2xl text-foreground font-bold">
                {calledTokens[0].room}
              </p>
            </div>

            {/* Previously Called Tokens */}
            {calledTokens.length > 1 && (
              <div className="w-full mt-2 sm:mt-4 space-y-2 sm:space-y-3">
                <p className="text-xs sm:text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-1 sm:mb-2 text-left px-2">Previous Tokens</p>
                {calledTokens.slice(1).map((token) => (
                  <div key={token.id} className="flex items-center justify-between bg-muted/30 p-2.5 sm:p-3.5 rounded-xl border border-border">
                    <div className="flex items-center gap-3 sm:gap-4">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 bg-muted rounded-lg flex items-center justify-center">
                        <span className="text-xl sm:text-2xl font-black">{token.number}</span>
                      </div>
                      <div className="text-left">
                        <p className="font-bold text-sm sm:text-base">{token.doctor}</p>
                        <p className="text-xs text-muted-foreground">{token.specialty}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-base sm:text-lg">{token.room}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : state.tokenCalled ? (
          <div className="text-center animate-in zoom-in duration-500 bg-primary/5 p-4 sm:p-6 lg:p-4 xl:p-8 rounded-2xl lg:rounded-3xl border border-primary/20 w-full pt-12 sm:pt-14 lg:pt-8">
            <p className="text-base sm:text-xl lg:text-lg xl:text-2xl text-primary font-bold uppercase tracking-widest mb-2 sm:mb-4">PHARMACY / BILLING</p>
            <h1 className="text-6xl sm:text-7xl md:text-8xl lg:text-[75px] xl:text-[110px] 2xl:text-[130px] font-black text-foreground tracking-tighter leading-none mb-3 sm:mb-6">
              {state.tokenCalled.number}
            </h1>
            <p className="text-lg sm:text-2xl md:text-3xl text-muted-foreground font-medium">
              Please proceed to {state.tokenCalled.doctor}
            </p>
          </div>
        ) : (
          <div className="text-center text-muted-foreground flex flex-col items-center">
            <Image src="/logo.png" alt="AMAZ Hospital" width={400} height={120} className="mb-4 object-contain opacity-80 max-w-[280px] sm:max-w-[360px]" priority />
            <p className="text-base sm:text-lg md:text-xl">Waiting for next token...</p>
          </div>
        )}
      </div>

      {/* Right Side: POS Receipt */}
      <div className="w-full lg:w-1/2 flex-1 lg:h-full bg-background p-3 sm:p-4 lg:p-4 xl:p-6 flex flex-col relative overflow-hidden">
        <div className="flex items-center gap-2.5 sm:gap-4 mb-2 sm:mb-3 lg:mb-2 xl:mb-4">
          <div className="w-9 h-9 sm:w-11 sm:h-11 bg-primary rounded-xl flex items-center justify-center">
            <Receipt className="w-4 h-4 sm:w-5 sm:h-5 text-primary-foreground" />
          </div>
          <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-primary">Your Receipt</h2>
        </div>

        <div className="flex-1 bg-card border border-border rounded-2xl overflow-hidden flex flex-col">
          {broadcastState?.status === "COMPLETED" ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center animate-in zoom-in-95">
              <CheckCircle2 className="w-16 h-16 text-emerald-500 mb-4" />
              <h3 className="text-3xl md:text-4xl font-black text-foreground mb-2">Payment Completed!</h3>
              <p className="text-lg text-muted-foreground mb-6">
                Thank you for visiting {broadcastState.storeName || "AMAZ Hospital"}.
              </p>
              {broadcastState.changeDueLkr !== undefined && broadcastState.changeDueLkr > 0 && (
                <div className="px-6 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-2xl md:text-3xl font-bold">
                  Change Due: LKR {broadcastState.changeDueLkr.toFixed(2)}
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-auto flex flex-col">
              {broadcastState?.status === "SCANNING" && broadcastState.lastScannedItem && (
                <div className="px-5 py-3 bg-primary/5 border-b border-primary/20 flex items-center justify-between gap-4 shrink-0">
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-primary block">
                      Last Added Item
                    </span>
                    <p className="text-base md:text-lg font-bold text-foreground truncate">
                      {broadcastState.lastScannedItem.name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs text-muted-foreground block">
                      Qty: {broadcastState.lastScannedItem.qty}
                    </span>
                    <span className="text-lg font-bold text-primary">
                      LKR {broadcastState.lastScannedItem.priceLkr.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
              <Table>
                <TableHeader className="bg-background">
                  <TableRow className="border-border border-b-2">
                    <TableHead className="text-sm sm:text-base py-2 sm:py-3">Item</TableHead>
                    <TableHead className="text-sm sm:text-base py-2 sm:py-3 text-center">Qty</TableHead>
                    <TableHead className="text-sm sm:text-base py-2 sm:py-3 text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayCart.map((item) => (
                    <TableRow key={item.id} className="border-border">
                      <TableCell className="text-sm sm:text-base md:text-lg font-medium py-2 sm:py-2.5">{item.name}</TableCell>
                      <TableCell className="text-sm sm:text-base md:text-lg text-center text-muted-foreground py-2 sm:py-2.5">{item.qty}</TableCell>
                      <TableCell className="text-sm sm:text-base md:text-lg text-right py-2 sm:py-2.5">LKR {(item.price * item.qty).toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                  {displayCart.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={3} className="h-32 sm:h-40 md:h-48 text-center text-base sm:text-lg text-muted-foreground">
                        <div className="flex flex-col items-center gap-2 sm:gap-3 justify-center">
                          <ShoppingBag className="w-8 h-8 sm:w-10 sm:h-10 opacity-50" />
                          No items scanned yet
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Totals Footer */}
          <div className="bg-background p-3 sm:p-4 lg:p-4 xl:p-6 border-t-2 border-border space-y-2 sm:space-y-3">
            <div className="flex justify-between text-base sm:text-lg xl:text-xl text-muted-foreground">
              <span>Subtotal</span>
              <span>LKR {displaySubtotal.toFixed(2)}</span>
            </div>
            {displayDiscount > 0 ? (
              <div className="flex justify-between text-base sm:text-lg xl:text-xl text-emerald-500 font-semibold">
                <span>{displayDiscountLabel}</span>
                <span>- LKR {displayDiscount.toFixed(2)}</span>
              </div>
            ) : null}
            <div className="flex justify-between text-2xl sm:text-3xl lg:text-3xl xl:text-4xl font-bold text-primary pt-2 sm:pt-3 border-t border-border">
              <span>Total</span>
              <span>LKR {displayTotal.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Payment Overlay */}
        {isPayingQrOrBank && (
          <div className="absolute inset-4 md:inset-8 bg-card/95 backdrop-blur-md border border-border rounded-2xl flex flex-col items-center justify-center p-8 text-center animate-in zoom-in-95 z-50 shadow-2xl">
            {activePaymentMethod === "QR" ? (
              <>
                <div className="w-64 h-64 bg-card text-card-foreground p-4 rounded-xl shadow-lg flex items-center justify-center mb-6">
                  {/* Placeholder for actual QR code */}
                  <div className="w-full h-full border-4 border-dashed border-neutral-300 flex items-center justify-center text-neutral-400 font-medium text-lg text-center p-4">
                    LANKAQR<br/>Code
                  </div>
                </div>
                <h2 className="text-3xl font-bold text-primary mb-2">Scan to Pay</h2>
                <p className="text-xl text-muted-foreground">Amount: LKR {displayTotal.toFixed(2)}</p>
              </>
            ) : (
              <>
                <div className="w-24 h-24 bg-primary/10 rounded-full flex items-center justify-center mb-6">
                  <Receipt className="w-12 h-12 text-primary" />
                </div>
                <h2 className="text-3xl font-bold text-primary mb-4">Bank Transfer Details</h2>
                <div className="bg-background border border-border rounded-xl p-6 text-left space-y-2 w-full max-w-sm mb-6">
                  <p className="text-muted-foreground text-sm">Bank Name</p>
                  <p className="text-lg font-semibold text-foreground mb-4">Commercial Bank</p>
                  <p className="text-muted-foreground text-sm">Account Name</p>
                  <p className="text-lg font-semibold text-foreground mb-4">AMAZ Hospital (Pvt) Ltd</p>
                  <p className="text-muted-foreground text-sm">Account Number</p>
                  <p className="text-2xl font-mono font-bold text-primary">1000 234 5678</p>
                </div>
                <p className="text-xl text-muted-foreground">Amount: LKR {displayTotal.toFixed(2)}</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
