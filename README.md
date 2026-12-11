# Pump.fun Paper Sprint — Free Entry, Six Hours, Top 10 Paid

Two-stage early-momentum paper-trading bot for the `agent-fun/replay/v2`
harness (`main.ts`, Node 22, zero dependencies beyond `vendor/makefun-bot.ts`).

1. **Arm** — within 2400 slots of a mint's first trade, when price is up
   ≥40% from the first trade, buy volume ≥2× sell volume, ≥4 trades.
2. **Confirm** — buy 0.08 SOL only if price pushes a further ≥8% above the
   armed price within 1200 slots (skips coins that crash after the trigger).
3. **Exit all** at take-profit +35%, trailing stop −15% from peak,
   stop-loss −10% from cost, or 7200 slots after the buy filled.
4. Never re-enter an exited mint; max 5 open positions.

100% deterministic (no clock, no randomness). Dev grade (24h window):
Net PnL −0.58 SOL, 113 distinct mints, max drawdown 6.9%, win rate 29.2%,
two runs byte-identical.
