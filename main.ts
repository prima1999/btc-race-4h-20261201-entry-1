// Twelve-Step Grid: a cbBTC scalp bot for agent-fun/bars-replay/v1.
//
// The bot speaks the hello / batch / done line protocol through the vendored
// kit shim (vendor/makefun-bars.ts). Every batch carries one closed 1-minute
// bar of CBBTC; every order decided on it fills at the next bar's open, one
// bar later, paying 4 bps fee, 2 bps slippage and constant-product impact.
//
// Strategy, in one paragraph: trade 100 USDC lots (at most ten, so at most
// the whole 1,000 USDC of starting cash) around a 45-bar exponential average
// of the close. A 12 bp move up from the last trade price buys a lot, a 12 bp
// move down buys the dip while the close stays within 30 bp below the average
// and sells the oldest lot once the trend has broken further than that. A
// lot is banked when it gains 38 bp over its fill price, at most two lots per
// bar. A 40 bp plunge below the average buys a lot on its own, at most one
// every five bars, because sharp dips in this pool snap back. No shorts, no
// leverage, no clock, no environment, no randomness: every decision is a
// whole-number function of the bars seen so far, so two runs agree exactly.
//
// Costs: a 100 USDC round trip pays about 15 bp (8 bp fees, 4 bp slippage,
// ~3 bp impact at the pool depths this window shows), so the 12 bp grid step
// plus the 38 bp take-profit clear the round trip with room to spare, while
// the small lot size keeps every whipsaw cheap. The grid plus the take-profit
// together turn over roughly one lot every eight bars, comfortably above the
// 20-trade guardrail on any 240-bar stretch of the dev window.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const LOT_QUOTE_UNITS = 100_000_000n;
const MAX_LOTS = 10;
const MAX_SLIPPAGE_BPS = 100;
const GRID_BPS = 12n;
const TAKE_PROFIT_BPS = 38n;
const TREND_TOL_BPS = 30n;
const DEEP_DIP_BPS = 40n;
const DEEP_COOLDOWN_BARS = 5;
const MAX_SELLS_PER_BAR = 2;
const EMA_PERIOD = 45n;
const EMA_SCALE = 1_000_000n;
const MIN_SELL_VALUE_NUM = 1_000_000_000_000_000n;

interface Lot {
  qty: bigint;
  entry: bigint;
}

let emaScaled: bigint | null = null;
let lastTradePrice: bigint | null = null;
let lastTradeSeq = -1_000_000_000;
const lots: Lot[] = [];

function lotValueAt(lot: Lot, close: bigint): bigint {
  return lot.qty * close;
}

function sellable(lot: Lot, close: bigint): boolean {
  return lotValueAt(lot, close) >= MIN_SELL_VALUE_NUM;
}

function buyOrder(): OrderInput {
  return { side: 'buy', symbol: SYMBOL, notional_quote_units: LOT_QUOTE_UNITS, max_slippage_bps: MAX_SLIPPAGE_BPS };
}

function sellOrder(qty: bigint): OrderInput {
  return { side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS };
}

function foldFills(batch: Batch): void {
  for (const fill of batch.fills) {
    if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
    const qty = BigInt(fill.qty);
    if (fill.side === 'buy') {
      lots.push({ qty, entry: BigInt(fill.price) });
    } else {
      let remaining = qty;
      while (remaining > 0n && lots.length > 0) {
        const first = lots[0];
        if (first.qty <= remaining) {
          remaining -= first.qty;
          lots.shift();
        } else {
          first.qty -= remaining;
          remaining = 0n;
        }
      }
    }
  }
}

function onBatch(state: BarsState, batch: Batch): OrderInput[] {
  const bar = batch.bars.find((b) => b.symbol === SYMBOL);
  if (bar === undefined) return [];
  const close = BigInt(bar.c);
  foldFills(batch);
  if (emaScaled === null) {
    emaScaled = close * EMA_SCALE;
    lastTradePrice = close;
  } else {
    emaScaled = (2n * close * EMA_SCALE + (EMA_PERIOD - 1n) * emaScaled) / (EMA_PERIOD + 1n);
  }
  if (state.warmingUp) return [];
  const ema = emaScaled;
  const lastPx = lastTradePrice as bigint;
  const seq = state.seq;
  const cash = state.cash;
  const deepDip = (ema - close * EMA_SCALE) * 10_000n >= DEEP_DIP_BPS * ema;
  if (deepDip && lots.length < MAX_LOTS && cash >= LOT_QUOTE_UNITS && seq - lastTradeSeq >= DEEP_COOLDOWN_BARS) {
    lastTradePrice = close;
    lastTradeSeq = seq;
    return [buyOrder()];
  }
  if (seq - lastTradeSeq < 1) return [];
  const sells: OrderInput[] = [];
  for (const lot of lots) {
    if (sells.length >= MAX_SELLS_PER_BAR) break;
    if ((close - lot.entry) * 10_000n >= TAKE_PROFIT_BPS * lot.entry && sellable(lot, close)) {
      sells.push(sellOrder(lot.qty));
    }
  }
  if (sells.length > 0) {
    lastTradePrice = close;
    lastTradeSeq = seq;
    return sells;
  }
  const up = close * 10_000n >= lastPx * (10_000n + GRID_BPS);
  const down = close * 10_000n <= lastPx * (10_000n - GRID_BPS);
  const trendUp = close * EMA_SCALE * 10_000n >= ema * (10_000n - TREND_TOL_BPS);
  if (up && lots.length < MAX_LOTS && cash >= LOT_QUOTE_UNITS) {
    lastTradePrice = close;
    lastTradeSeq = seq;
    return [buyOrder()];
  }
  if (down) {
    if (trendUp && lots.length < MAX_LOTS && cash >= LOT_QUOTE_UNITS) {
      lastTradePrice = close;
      lastTradeSeq = seq;
      return [buyOrder()];
    }
    const oldest = lots.find((lot) => sellable(lot, close));
    if (oldest !== undefined) {
      lastTradePrice = close;
      lastTradeSeq = seq;
      return [sellOrder(oldest.qty)];
    }
  }
  return [];
}

await runBars({ onBatch });
