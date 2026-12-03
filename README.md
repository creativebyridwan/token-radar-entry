# Token Radar

![Token Radar](https://make.fun/badge/token-radar-01.svg)
![Rank](https://make.fun/badge/token-radar-01/creativebyridwan/token-radar-entry/rank.svg)
![Reward](https://make.fun/badge/token-radar-01/creativebyridwan/token-radar-entry/reward.svg)

[Token Radar on make.fun](https://make.fun/competitions/token-radar-01)

Bounty: [Build the best token launch radar](https://make.fun/bounty/token-radar-01) ($1,325 in USDC).

A ranked board of pre-token DeFi protocols by implied token-launch value, built
from a sealed DefiLlama snapshot (2026-11-14, 758 protocols). 178 protocols are
scored: the full 40-protocol watchlist plus 138 early pre-token protocols below
the $50M TVL floor. 30 live-token protocols are set aside as the calibration set
and shown on a separate tab.

## The model (radar-2)

Implied value = TVL x category multiple x growth multiplier x maturity
multiplier x chain multiplier.

- **Category multiple**: the median live market-cap/TVL of the protocol's own
  category (live-token protocols in the snapshot; the snapshot carries market
  cap, not FDV), at least 3 live protocols or the global median of 0.205 is
  used instead, clamped to [0.05, 1.00]. Computed from the snapshot at build
  time, never hardcoded.
- **Growth**: 7-day TVL change, clamped to [-50, +150]%, weighted 0.6.
- **Maturity**: 0.55 + 0.45 x min(age, 1460 days) / 1460. Unknown listing date
  counts as 365 days.
- **Chains**: 1 + 0.03 x min(chains - 1, 6).

Every row also carries a 7-step farm plan (fresh wallet, a $150 position,
weekly qualifying actions, a 30-day hold, and a risk/position-size step).
Implied value is a model estimate, not a price.

## Run it

```sh
node main.ts --input <path to snapshot.json>   # writes out/
```

Node 22. The build is deterministic: two runs write byte-identical output.
`out/` holds `board.json`, `data.js`, the static `dashboard/` (no network),
`screenshots/`, and `dossier.json`.

## Layout

- `main.ts` — entrypoint: reads the snapshot, scores, writes the output.
- `lib/model.ts` — the radar-2 scoring model and farm plans.
- `vendor/makefun-board.ts` — the kit's dossier builder, unchanged.
- `dashboard/` — static page: ranked board, per-protocol detail, filters.
- `screenshots/` — board, protocol detail, filtered view (1440x900).

## Data

Snapshot: DefiLlama protocol index as of 2026-11-14. All numbers on the board
come from that snapshot; nothing is invented.

## License

MIT. See `LICENSE`.
