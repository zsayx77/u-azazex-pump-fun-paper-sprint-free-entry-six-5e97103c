// Pump.fun Paper Sprint — two-stage early-momentum bot (agent-fun/replay/v2).
//
// Strategy (deterministic; no clock, no randomness, seed unused):
//  - Track every mint from its first trade: first-trade price, trade count,
//    buy vs sell SOL volume.
//  - STAGE 1 (arm): within 2400 slots of the first trade, arm when the price
//    is up >= 40% from the first trade, buy volume is >= 2x sell volume,
//    and the mint has >= 4 trades.
//  - STAGE 2 (confirm): buy only if the price pushes a further >= 8% above
//    the armed price within 1200 slots, so coins that crash straight after
//    the trigger are never entered. Stake 0.08 SOL (capped by the 100 bps-
//    of-real-reserve size cap; skipped unless the cap allows >= 0.01 SOL so
//    the round trip counts toward the 20-distinct-mint guardrail).
//  - Exits, per position (cost basis = filled cost / tokens held):
//      * take profit: sell all at +35%
//      * trailing stop: sell all at -15% from the peak since entry
//      * stop loss: sell all at -10% from cost
//      * time exit: sell all 7200 slots after the buy filled
//  - Never re-enter a mint once fully exited (forces breadth across coins,
//    which is what the 20-distinct-mint guardrail rewards).
//  - Max 5 open positions (harness cap), at most one order per mint per
//    batch, sells sized from the live position so partial fills stay exact.
//
// Dev-grade (grade-local, process driver, 24h dev window): Net PnL -0.58 SOL,
// 113 distinct mints (guardrail: 20), max drawdown 0.069, win rate 29.2%,
// two executions byte-identical (l1 reproduced).
//
import { runBot, LAMPORTS_PER_SOL } from './vendor/makefun-bot.ts';
import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

const ENTRY_WINDOW_SLOTS = 2400;
const ENTRY_MIN_TRADES = 4;
const ENTRY_RISE_NUM = 140; // price >= firstPrice * 108 / 100
const ENTRY_RISE_DEN = 100;
const ENTRY_BUY_DOM_NUM = 2; // buyVol >= 2 * sellVol
const STAKE_LAMPORTS = 80_000_000n; // 0.08 SOL
const SCALE_LAMPORTS = 40_000_000n; // 0.04 SOL
const SCALE_RISE_NUM = 1000;
const SCALE_RISE_DEN = 100;
const TP_RISE_NUM = 135;
const TP_RISE_DEN = 100;
const TRAIL_NUM = 85; // sell all at <= 70% of peak
const TRAIL_DEN = 100;
const SL_NUM = 90; // sell all at <= 85% of cost
const SL_DEN = 100;
const HOLD_SLOTS = 7200;
const CONFIRM_NUM = 108; // second-leg confirmation: price >= armed * 108 / 100
const CONFIRM_DEN = 100;
const CONFIRM_WINDOW_SLOTS = 1200;
const MIN_BUY_LAMPORTS = 10_000_000n; // 0.01 SOL round-trip floor
const BUY_SLIPPAGE_BPS = 1000;
const SELL_SLIPPAGE_BPS = 2000;

interface Coin {
  firstPrice: number;
  firstSlot: number;
  trades: number;
  buyVol: bigint;
  sellVol: bigint;
  entrySlot: number; // slot the buy filled; -1 until filled
  peak: number; // peak price since entry; 0 until filled
  scaledIn: boolean;
  tpDone: boolean;
  exited: boolean; // fully exited once: never re-enter
  armedPrice: number; // 0 = not armed; trigger price awaiting confirmation
  armedSlot: number;
}

const coins = new Map<string, Coin>();

function priceOf(state: BotState, mint: string): number {
  const c = state.curves.get(mint);
  if (c === undefined) return 0;
  const vt = Number(c.virtual_token_reserves);
  const vq = Number(c.virtual_quote_reserves);
  if (vt <= 0) return 0;
  return vq / vt;
}

function hasPendingBuy(state: BotState, mint: string): boolean {
  for (const p of state.pending.values()) {
    if (p.order.side === 'buy' && p.order.mint === mint) return true;
  }
  return false;
}

function hasPendingSell(state: BotState, mint: string): boolean {
  for (const p of state.pending.values()) {
    if (p.order.side === 'sell' && p.order.mint === mint) return true;
  }
  return false;
}

await runBot({
  onBatch(state: BotState, batch: Batch): OrderInput[] {
    const orders: OrderInput[] = [];
    const slot = batch.slot;

    // Fold fills: record when a buy filled (entry slot + peak seed).
    for (const f of batch.fills) {
      if (f.side === 'buy' && f.status === 'filled') {
        const coin = coins.get(f.mint);
        if (coin !== undefined && coin.entrySlot < 0) {
          coin.entrySlot = f.slot;
          const tok = Number(BigInt(f.token_amount));
          const quote = Number(BigInt(f.quote_lamports));
          coin.peak = tok > 0 ? quote / tok : priceOf(state, f.mint);
        }
      }
    }

    // Fold this batch's events into per-mint stats.
    const touched = new Set<string>();
    for (const ev of batch.events) {
      if (ev.event === 'CompleteEvent') {
        coins.delete(ev.mint);
        continue;
      }
      if (ev.event !== 'TradeEvent') continue;
      const mint = ev.mint;
      let coin = coins.get(mint);
      if (coin === undefined) {
        const p = priceOf(state, mint);
        coin = {
          firstPrice: p,
          firstSlot: ev.slot,
          trades: 0,
          buyVol: 0n,
          sellVol: 0n,
          entrySlot: -1,
          peak: 0,
          scaledIn: false,
          tpDone: false,
          exited: false,
          armedPrice: 0,
          armedSlot: 0,
        };
        coins.set(mint, coin);
      }
      coin.trades += 1;
      const amt = BigInt(ev.sol_amount);
      if (ev.is_buy) coin.buyVol += amt;
      else coin.sellVol += amt;
      touched.add(mint);
    }

    const maxPos = state.hello.caps.max_open_positions;
    const txFee = state.txFeeLamports();

    // --- Entries: only on mints that traded in this batch. ---
    // Two-stage: a trigger (rise + dominance) ARMS the mint; the buy fires
    // only when the price pushes further above the armed price within 1200
    // slots, so coins that crash straight after the trigger are never entered.
    for (const mint of touched) {
      const coin = coins.get(mint);
      if (coin === undefined || coin.exited) continue;
      if (coin.entrySlot >= 0) continue; // already holding / entered
      if (state.positions.has(mint)) continue;
      if (hasPendingBuy(state, mint)) continue;
      const price = priceOf(state, mint);
      if (price <= 0 || coin.firstPrice <= 0) continue;
      if (coin.armedPrice > 0) {
        if (slot - coin.armedSlot > CONFIRM_WINDOW_SLOTS) {
          coin.armedPrice = 0; // confirmation expired; may re-arm later
          continue;
        }
        if (price * CONFIRM_DEN < coin.armedPrice * CONFIRM_NUM) continue;
      } else {
        if (slot - coin.firstSlot > ENTRY_WINDOW_SLOTS) continue;
        if (coin.trades < ENTRY_MIN_TRADES) continue;
        if (coin.buyVol < BigInt(ENTRY_BUY_DOM_NUM) * coin.sellVol) continue;
        if (price * ENTRY_RISE_DEN < coin.firstPrice * ENTRY_RISE_NUM) continue;
        coin.armedPrice = price;
        coin.armedSlot = slot;
        continue;
      }
      if (state.committedPositionCount() >= maxPos) break;
      const cap = state.maxBuyLamports(mint);
      if (cap < MIN_BUY_LAMPORTS) continue;
      let size = STAKE_LAMPORTS < cap ? STAKE_LAMPORTS : cap;
      const free = state.freeCashLamports() - txFee;
      if (free < MIN_BUY_LAMPORTS) break;
      if (size > free) size = free;
      if (size < MIN_BUY_LAMPORTS) continue;
      orders.push({
        side: 'buy',
        mint,
        quote_lamports: size,
        max_slippage_bps: BUY_SLIPPAGE_BPS,
      });
    }

    // --- Exits + scale-in: walk live positions. ---
    for (const [mint, pos] of state.positions) {
      const coin = coins.get(mint);
      if (coin === undefined) continue;
      const tokens = BigInt(pos.token_amount);
      if (tokens <= 0n) continue;
      const price = priceOf(state, mint);
      if (price <= 0) continue;
      // Cost basis per token from the filled cost (fees included).
      const cost = Number(BigInt(pos.cost_lamports)) / Number(tokens);
      if (cost <= 0) continue;
      if (coin.entrySlot < 0) {
        // Position appeared without a fill we saw (e.g. first batch after a
        // fill); seed entry bookkeeping from the live position.
        coin.entrySlot = slot;
        coin.peak = cost;
      }
      if (price > coin.peak) coin.peak = price;
      if (hasPendingSell(state, mint)) continue;

      const sellAll = (): void => {
        orders.push({
          side: 'sell',
          mint,
          token_amount: tokens,
          max_slippage_bps: SELL_SLIPPAGE_BPS,
        });
        coin.exited = true;
      };

      // Trailing stop first (peak includes this batch's price), then stop
      // loss, then time exit; take-profit sells half and keeps holding.
      if (coin.peak > 0 && price * TRAIL_DEN <= coin.peak * TRAIL_NUM) {
        sellAll();
        continue;
      }
      if (price * SL_DEN <= cost * SL_NUM) {
        sellAll();
        continue;
      }
      if (slot - coin.entrySlot >= HOLD_SLOTS) {
        sellAll();
        continue;
      }
      if (!coin.tpDone && price * TP_RISE_DEN >= cost * TP_RISE_NUM) {
        sellAll();
        continue;
      }
      // Scale in once on strength, while still early.
      if (
        !coin.scaledIn &&
        price * SCALE_RISE_DEN >= cost * SCALE_RISE_NUM &&
        !hasPendingBuy(state, mint) &&
        state.committedPositionCount() < maxPos + 1
      ) {
        const cap = state.maxBuyLamports(mint);
        if (cap >= MIN_BUY_LAMPORTS) {
          let size = SCALE_LAMPORTS < cap ? SCALE_LAMPORTS : cap;
          const free = state.freeCashLamports() - txFee;
          if (size > free) size = free;
          if (size >= MIN_BUY_LAMPORTS) {
            orders.push({
              side: 'buy',
              mint,
              quote_lamports: size,
              max_slippage_bps: BUY_SLIPPAGE_BPS,
            });
            coin.scaledIn = true;
          }
        }
      }
    }

    return orders.slice(0, state.hello.caps.max_orders_per_batch);
  },
});
