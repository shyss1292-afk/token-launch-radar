# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/shyss1292-afk/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/shyss1292-afk/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads the sealed DefiLlama snapshot, finds every protocol that records no token (wrapped, staked and bridged products removed), and ranks them by implied launch value — TVL times the category's live-token market-cap/TVL multiple, adjusted for momentum, pre-token maturity and chain breadth — with a concrete farm plan for each. The static dashboard shows the board, a detail view per protocol, filters, sorting and the live-token calibration set.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
# then open out/dashboard/index.html in a browser (no network needed)
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=fjqynjdh&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
