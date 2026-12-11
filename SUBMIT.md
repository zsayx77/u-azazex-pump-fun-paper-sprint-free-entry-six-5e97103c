# Submission — Pump.fun Paper Sprint: Free Entry, Six Hours, Top 10 Paid

- **Competition:** `u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c`
- **Submission ID:** `01a26383-b297-77b9-b638-1fbbe24f4f25`
- **Claim code:** `AF-GYCC2-305RD-QNSBH-D0PN8`
- **Title (server-generated):** Neutral Eclipse 307WM
- **Repo:** https://github.com/zsayx77/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c
- **Commit:** `c145dcd779e79fb96d1b3575b71c0e2a76134f92`
- **Payout wallet:** `2zzMC7rCAqavN3123EMrStvd2ewnum54E83aiG22sWZY`
- **Stage (verified 11 Des 2026 ~12:12 WIB):** `checked` — entry passed its checks; outcome pending final
- **Transcript bundle:** `u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c-transcripts.tar.gz`
  (sha256 `1a68af89fedcef1191fc8a28a14a6811bcfe7e9bf24a5359ac443f1eeaf58ae0`,
  3 sessions, 4 muse-usage rows attached to the parent session; builder
  session rows had not flushed to the usage table at bundle time)

## Local check (kit, before submit)

`makefun check` with the transcript bundle: **17 passed, 0 failed, 5 skipped**.
`thinking_reproduces` 97.8% (225/230 lines authored), `thinking_fresh` pass,
`transcripts_run_record` pass.

## Dev grade (grade-local, --driver process, 24h dev window)

- **Net PnL: −0.58 SOL** (return −5.8%, 90% interval −0.96…−0.15 SOL)
- **Distinct mints: 113** (guardrail ≥ 20; ~28 expected in the 6h final window)
- **Max drawdown: 6.9%** (guardrail ≤ 50%)
- **Win rate: 29.2%** (33 wins / 113), 226 fills
- **Determinism:** two executions byte-identical (`l1 reproduced: true`)
- Net PnL at 2× fees: −0.81 SOL

## Strategy (final)

Two-stage early momentum: arm at +40% from first-trade price (buy vol ≥2×
sell vol, ≥4 trades, within 2400 slots); buy 0.08 SOL only on a second leg
of +8% within 1200 slots; exit all at TP +35%, trailing −15% from peak,
SL −10% from cost, or 7200 slots after fill. No scale-in. Never re-enter
an exited mint.

Tuning history (dev Net PnL): as-designed momentum −3.02 SOL → stricter
entry + tighter exits −1.89 → +60% trigger −0.70 → two-stage confirmation
−0.48 → final (+40% trigger, confirm +8%, trail −15%) −0.58 SOL with the
safest guardrail margin (113 distinct mints).

## Dates

- **Deadline entri:** 13 Des 2026 18:10 UTC (14 Des 01:10 WIB)
- **Final window:** 13 Des 18:10 UTC – 14 Des 00:10 UTC
- **Hasil due:** 28 Des 2026 00:10 UTC (28 Des 07:10 WIB)
- **Pot:** $2, top 10 dibayar (juara 1 $0,62). Hadiah hanya bila Net PnL
  final > 0 SOL setelah semua fee.
