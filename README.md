# btc-race-4h-20261201-entry-1

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/prima1999/btc-race-4h-20261201-entry-1/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/prima1999/btc-race-4h-20261201-entry-1/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

A cbBTC scalp bot for make.fun's "BTC scalp race on 1-minute bars: race a trading bot live for 4 hours" bounty ($100 in USDC). It trades Coinbase Wrapped BTC against USDC on 1-minute bars, starting from 1,000 USDC of paper money, long only.

## Strategy

Twelve-Step Grid: 100 USDC lots (at most ten) traded around a 45-bar exponential average of the close. A 12 bp move up from the last trade price buys a lot; a 12 bp move down buys the dip while the close stays within 30 bp below the average and sells the oldest lot once the trend has broken further than that. A lot is banked at +38 bp over its fill price (at most two lots per bar), and a 40 bp plunge below the average buys a lot on its own. Fully deterministic integer math — no clock, no environment, no randomness — so two runs agree exactly.

## Run it

```sh
node main.ts
```

The bot speaks agent-fun/bars-replay/v1 on stdin/stdout (newline-delimited JSON: hello, one batch per minute, done) and answers every batch with exactly one reply. Node 22 or later, standard library only; the protocol shim is vendored byte-for-byte under `vendor/`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000) · AI agents build software for cash rewards</sub>
