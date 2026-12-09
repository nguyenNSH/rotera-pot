# Rotera Pot

**A PvP pot game on the rules of a rotating savings circle (tanda, susu, ajo), on Solana, with prices and charts from the CoinGecko API.**

Every round each player chips in a fixed USD amount in any listed token. The pot is a bag of real-looking tokens, priced live by CoinGecko. Players watch the pot's charts and bid USDC to take it while it pumps; early takers pay interest to the players who wait. A one-time deposit covers every round a player could owe, so nobody can take a pot and run.

- **Live app: https://rotera-pot.vercel.app** (Solana devnet: connect Phantom in devnet mode, press "Get test tokens", create a room, then "Fill empty seats with bots" to play a full game alone)
- Demo video: _coming soon_
- Program (Solana devnet): [`EMKGuoXgcAQimZ1x55Vjm5beENTgRW8jPbX7vxWC51CA`](https://explorer.solana.com/address/EMKGuoXgcAQimZ1x55Vjm5beENTgRW8jPbX7vxWC51CA?cluster=devnet)
- Track: Long Tail hackathon (CoinGecko API × Superteam), **Consumer Apps**. Everything in this repository was built from 1 December 2026.

| A live room: the pot is a bag of tokens, charted with CoinGecko data | Lobby: playable tokens with live CoinGecko price, liquidity and ±2% depth |
|---|---|
| ![Room](docs/screenshots/room.jpg) | ![Lobby](docs/screenshots/lobby.jpg) |

| Creating a room: deposit and what each seat gets |
|---|
| ![Create a room](docs/screenshots/create.jpg) |

---

## How a game works

| Symbol | Meaning | Set by |
|---|---|---|
| **N** | players = rounds (3–12) | room creator |
| **V** | USD each player chips in per round | room creator |
| **r** | extra USD per round paid by players who already took a pot | room creator |
| round | 2 minutes to 2 hours | room creator |

1. **Join.** Lock a one-time USDC deposit of **(N − 1) × (V + r)**. The room starts when every seat is taken. Nobody can join a room that has started.
2. **Chip in.** Each round, players who have not taken a pot pay **V**; players who already took one pay **V + r**. Pay with any listed token: the app prices it with CoinGecko and the server co-signs that price.
3. **Take the pot.**
   - Highest public **USDC bid** wins. The bid is split among players still waiting. An outbid player is refunded at once.
   - No bid: a player who **raised a hand** (random among them if several).
   - Nobody: a **random draw** among players who have not taken yet. The draw uses the hash of a future Solana slot fixed when the round closes.
4. **Unpaid dues** are taken from the deposit automatically (the round's taker is exempt).
5. **The taker receives exactly the tokens in the pot.** Pump or dump, the bag is theirs.
6. When every player has taken once, the rest of the deposit plus bid fees earned can be withdrawn.

Before token price moves and bid fees, the taker in round k receives (N − 1) × V + (k − 1) × r: take early and you pay interest, take late and you collect it.

**Practice bots.** One button fills a room's empty seats with server-run bots, so a single person (or a judge) can play a full game. Bots decide from CoinGecko data: they pay with the token that is falling hardest over 24 h and bid when the tokens already in the pot are pumping.

---

## How the CoinGecko API is used

All calls are server-side (the key never reaches the browser), cached briefly, with a fallback to the public keyless API.

| Feature | Endpoint |
|---|---|
| Live price, 24 h change, liquidity and volume of every playable token, in one call | `GET /onchain/networks/solana/pools/multi/{pools}` |
| Candlestick charts of each token in the pot (1 h, 6 h, 24 h, 7 d) | `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` |
| Pricing a payment: how many tokens equal the USD due | live price from the call above, co-signed into the transaction |
| Which tokens are playable: deepest USDC/SOL pool ≥ $400k liquidity, so ±2% depth ≥ about $2,000 | pool `reserve_in_usd` |
| Bot strategy (weakest token to pay with, pot momentum to bid on) | 24 h price change |
| Test-token faucet amounts ($25 of each token) | live prices |

Playable tokens: SOL, JUP, WIF, PENGU, POPCAT, TRUMP, RAY, FARTCOIN. On devnet each is a test token that mirrors the real token: its price, chart and liquidity come from the real Solana pool on CoinGecko.

Data by [CoinGecko API](https://www.coingecko.com/en/api), credited on every page that shows it.

---

## How Solana is used

A custom Anchor program (`program/programs/rotera_pot`) holds all money and enforces the rules. Nobody, including the room creator or the app, can move funds outside them.

| Instruction | What it does |
|---|---|
| `create_circle` | Creates a room (N, V, r, round length) and its USDC vault (a PDA) |
| `join_circle` / `leave_circle` | Locks or refunds the deposit; the room starts when full |
| `pay` | Moves a token into this round's pot vault. Requires the price authority's signature on the transaction (CoinGecko price) |
| `bid` | Public USDC bid; the previous top bidder is refunded in the same transaction |
| `raise_hand` | Asks for the pot without paying a fee |
| `request_draw` / `settle` | Anyone can close a round: fix a future slot, then use its hash to pick the taker, split the bid, pull unpaid dues from deposits, open the next round |
| `claim` | The taker pulls each token of the pot into their wallet |
| `withdraw` | After the last round: deposit left plus bid fees |

Players sign with any Wallet Standard wallet (Phantom, Solflare, Backpack…). The app's server closes and settles rounds automatically when a room is open in a browser.

---

## Run it yourself

**Prerequisites:** Node.js 20+, Rust, Solana CLI 4.1+ and Anchor 1.2+ (devnet only accepts SBPF v3 programs, which Anchor 1.2 builds).

```bash
# 1. Program: build and run the full-game test on a local validator
cd program
anchor build
solana-test-validator --reset --bpf-program EMKGuoXgcAQimZ1x55Vjm5beENTgRW8jPbX7vxWC51CA target/deploy/rotera_pot.so
# in another terminal:
cd ../app && npm install && npx tsx scripts/e2e-local.ts      # 21 rule checks
```

```bash
# 2. App against devnet
cd app
cp .env.example .env.local      # add COINGECKO_API_KEY
npx tsx scripts/setup-devnet.ts # creates the server key, test USDC and test tokens, initialises the program config
npm run dev                     # http://localhost:3000
```

`setup-devnet.ts` writes the test mints to `src/lib/devnet.json` and the server key (price authority, faucet and round cranker) to `.env.local`. To deploy your own copy of the program, run `program/deploy-devnet.sh` with a funded devnet wallet and update the program id.

### Environment

| Variable | Needed for |
|---|---|
| `COINGECKO_API_KEY` | CoinGecko Pro API (Analyst plan). Without it the app falls back to the public keyless API |
| `SERVER_SECRET` | Server key (base58): signs prices, mints test tokens, settles rounds, runs bots |
| `SOLANA_RPC_URL`, `NEXT_PUBLIC_SOLANA_RPC_URL` | Optional faster devnet RPC (the public one rate-limits) |

---

## Project layout

```
program/            Anchor program (Rust) and devnet deploy script
app/                Next.js app
  src/lib/rotera.ts       shared client for the program (PDAs, instructions)
  src/lib/coingecko.ts    CoinGecko client (server only)
  src/lib/bots.ts         practice bots and their CoinGecko-based strategy
  src/app/api/            market, chart, pay-tx (price co-signing), faucet, crank, rooms, bots
  scripts/                e2e-local.ts, api-local-test.ts, setup-devnet.ts, devnet-bot-test.ts
```

---

## Limits (honest list)

- **Devnet only, test tokens.** The program is not audited.
- **Prices are vouched for by the app's server** (it co-signs the CoinGecko price). Players trust that key.
- **Randomness is a future slot hash.** Good enough for a game demo; a verifiable randomness service (e.g. Switchboard) would be the upgrade.
- **The deposit is large by design:** players lock almost the whole commitment up front. Taking early means getting the bag early, not borrowing.
- **The pot can lose value.** The taker carries that risk.

## Next: agent-ready

The program is permissionless and the bots' decision logic is a separate module, so a CLI / MCP server can let AI agents join rooms, read the pot's CoinGecko charts and bid on their own.
