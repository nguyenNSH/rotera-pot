# Rotera Pot

**A PvP pot game on the rules of a rotating savings circle (tanda, susu, ajo), on Solana, with prices and charts from the CoinGecko API.**

Every round each player chips in a fixed USD amount in any listed token. The pot is a bag of tokens, priced live by CoinGecko. Players watch the pot's charts and bid USDC to take it while it pumps; early takers pay interest to the players who wait. A one-time deposit covers every round a player could owe, so nobody can take a pot and run.

| | |
|---|---|
| **Live app** | **https://rotera-pot.vercel.app** (Solana devnet) |
| **Demo video** | [Watch a full game (2 min)](docs/rotera-pot-demo.mp4) |
| **Program** | [`EMKGuoXgcAQimZ1x55Vjm5beENTgRW8jPbX7vxWC51CA`](https://explorer.solana.com/address/EMKGuoXgcAQimZ1x55Vjm5beENTgRW8jPbX7vxWC51CA?cluster=devnet) on devnet |
| **Track** | Long Tail hackathon (CoinGecko API × Superteam): Consumer Apps |

[![Demo video: a full 3-player game against practice bots](docs/screenshots/demo-poster.jpg)](docs/rotera-pot-demo.mp4)

_Demo video: one full 3-player game against practice bots, on devnet. Waiting time is fast-forwarded. Music synthesised from code (`video/music.ts`)._

| A live room: the pot is a bag of tokens, charted with CoinGecko data | Lobby: playable tokens with live CoinGecko price, liquidity and ±2% depth |
|---|---|
| ![Room](docs/screenshots/room.jpg) | ![Lobby](docs/screenshots/lobby.jpg) |

---

## Try it in two minutes

No wallet or crypto needed. Everything runs on Solana devnet with test tokens.

1. Open **https://rotera-pot.vercel.app**, click **Select Wallet → Burner Wallet** (Phantom, Solflare or Backpack in devnet mode also work).
2. Click **Get test tokens**: 300 test USDC, about $25 of each test token, and a little devnet SOL for fees.
3. **Create room**: 3 players, 1-minute rounds, $5 per round, $1 interest. Keep "Take the first seat now" ticked.
4. In the room, click **🤖 Fill empty seats with bots**. The game starts.
5. Each round: **Pay** with any token, watch the pot's charts, **Bid** to take the pot or **Raise hand**.
6. When you take a pot, **Claim** the bag to your wallet. After the last round, **Withdraw** what is left of your deposit plus bid fees.

---

## Why

Rotating savings circles are played with friends and family in many countries: everyone chips in every round and one person takes the whole pot, until everyone has had a turn. They break in two familiar ways: the organiser runs off with the money, or someone takes an early pot and stops paying.

Rotera Pot keeps the social game and fixes both problems on Solana, then turns it into a fast PvP game:

- **No organiser holds the money.** Deposits and pots sit in program accounts that follow the rules and nothing else.
- **Nobody can run.** A one-time deposit covers every round a player could still owe, and unpaid dues are taken from it automatically.
- **The pot is a bag of tokens, not cash.** Its value moves with the market, so taking it is a decision: grab the bag now while its tokens pump, or wait and collect interest from the players who took early.
- **CoinGecko data drives every decision:** what each payment is worth, which tokens are liquid enough to play, and the charts players read before they bid.

---

## Inspiration

- **Real life.** Rotera Pot starts from a game people already play with real money: the rotating savings circle run among friends, family and neighbours (tanda, susu, ajo and many local names). Everyone knows the rules, and everyone knows how it goes wrong. We kept the rules and the social feel, and let a Solana program replace the trust in the organiser.
- **Jupiter's gamification.** Jupiter turns onchain finance into something people play, from prediction markets to token baskets. Rotera Pot borrows that spirit. The pot is a bag of tokens like a basket, every round is a short timed match, bids are public and instant, and the result is a token bag you can claim, share and watch pump or dump.

---

## Game rules

| Symbol | Meaning | Set by |
|---|---|---|
| **N** | players = rounds (3–12) | room creator |
| **V** | USD each player chips in per round | room creator |
| **r** | extra USD per round paid by players who already took a pot | room creator |
| round | 1 minute to 2 hours | room creator |

1. **Join.** Lock a one-time USDC deposit of **(N − 1) × (V + r)**. The room starts when every seat is taken; nobody can join a room in play. Before it starts, a player can leave and get the deposit back.
2. **Chip in.** Each round, players who have not taken a pot pay **V**; players who already took one pay **V + r**. Pay with any listed token: the app prices it with CoinGecko and co-signs that price.
3. **Take the pot.**
   - Highest public **USDC bid** wins. The bid is split among players still waiting. An outbid player is refunded at once.
   - No bid: a player who **raised a hand** (random among them if several).
   - Nobody: a **random draw** among players who have not taken yet, using the hash of a future Solana slot fixed when the round closes.
4. **Unpaid dues** come out of the deposit automatically (the round's taker is exempt).
5. **The taker receives exactly the tokens in the pot.**
6. When every player has taken once, the rest of the deposit plus bid fees earned can be withdrawn.

Before token price moves and bid fees, the taker in round k receives **(N − 1) × V + (k − 1) × r**. Example with N = 10, V = $10, r = $1:

| Takes in round | Pot | Pays in total | Result |
|---|---|---|---|
| 1 | $90 | $99 | −$9 |
| 5 | $94 | $95 | −$1 |
| 6 | $95 | $94 | +$1 |
| 10 | $99 | $90 | +$9 |

**Practice bots.** One button fills a room's empty seats with server-run bots, so one person can play a full game. Bots decide from CoinGecko data: they pay with the token that is falling hardest over 24 h, bid when the tokens already in the pot are pumping, and otherwise sometimes raise a hand. Rooms with bots are labelled as practice rooms.

---

## How the CoinGecko API is used

All calls are made server-side (the key never reaches the browser) and cached for a few seconds. Without a key the app falls back to the public keyless GeckoTerminal API (by CoinGecko).

| Feature | Endpoint |
|---|---|
| Live price, 24 h change, liquidity and volume of every playable token, in one call | `GET /onchain/networks/solana/pools/multi/{pools}` |
| Candlestick charts of each token in the pot (1 h, 6 h, 24 h, 7 d) | `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` |
| Pricing a payment: how many tokens equal the USD due | live price, co-signed into the payment transaction |
| Which tokens are playable: deepest USDC/SOL pool with ≥ $400k liquidity and ≥ about $2,000 of ±2% depth (estimated from reserves) | pool `reserve_in_usd` |
| Live value of the pot | live prices × tokens in the pot |
| Bot strategy: weakest token to pay with, pot momentum to bid on | 24 h price change |
| Test-token faucet amounts (about $25 of each token) | live prices |

Playable tokens: **SOL, JUP, WIF, PENGU, POPCAT, TRUMP, RAY, FARTCOIN**. On devnet each one is a test token that mirrors the real token: its price, chart and liquidity come from the real Solana pool on CoinGecko.

Data by [CoinGecko API](https://www.coingecko.com/en/api), credited on every page that shows it.

---

## How Solana is used

A custom Anchor program ([`program/programs/rotera_pot`](program/programs/rotera_pot/src/lib.rs)) holds all the money and enforces the rules. Nobody, including the room creator or the app, can move funds outside them.

| Instruction | What it does |
|---|---|
| `create_circle` | Creates a room (N, V, r, round length) and its USDC vault (a PDA) |
| `join_circle` / `leave_circle` | Locks or refunds the deposit; the room starts when full |
| `pay` | Moves a token into this round's pot vault. Needs the price authority's signature on the transaction (the CoinGecko price) |
| `bid` | Public USDC bid; the previous top bidder is refunded in the same transaction |
| `raise_hand` | Asks for the pot without paying a fee |
| `request_draw` / `settle` | Anyone can close a round: fix a future slot, then use its hash to pick the taker, split the bid, pull unpaid dues from deposits and open the next round |
| `claim` | The taker pulls each token of the pot into their wallet |
| `withdraw` | After the last round: deposit left plus bid fees |

- **Accounts:** one `Config`, one `Circle` per room (players, deposits, round state), one `Round` per round (taker, pot value, winning bid). Every vault is a token account owned by a program PDA.
- **Wallets:** any Wallet Standard wallet (Phantom, Solflare, Backpack) or a devnet burner wallet kept in the browser.
- **Rounds move on their own:** while a room is open in a browser, the app's server closes and settles rounds. The instructions are permissionless, so anyone can do it.

### Architecture

```mermaid
flowchart LR
  W["Player wallet<br/>(Phantom or burner)"] -- signs --> P["Solana program<br/>rotera_pot"]
  P --- V[("Deposit vault and<br/>round pots (PDAs)")]
  A["Next.js app<br/>(Vercel)"] -- "prices, liquidity, OHLCV" --> CG[("CoinGecko API")]
  A -- "pay tx co-signed with the CoinGecko price" --> W
  A -- "settles rounds, runs practice bots" --> P
  W -- "reads rooms and pots" --> P
```

---

## Run it yourself

**Prerequisites:** Node.js 20+, Rust, Solana CLI 4.1+ and Anchor 1.2+ (devnet accepts SBPF v3 programs, which Anchor 1.2 builds).

```bash
# Program: build, then run the full-game test on a local validator
cd program
anchor build
solana-test-validator --reset --bpf-program EMKGuoXgcAQimZ1x55Vjm5beENTgRW8jPbX7vxWC51CA target/deploy/rotera_pot.so
# in another terminal, from the repo root:
cd app && npm install && npx tsx scripts/e2e-local.ts   # 21 rule checks
```

```bash
# App against devnet
cd app
cp .env.example .env.local      # add COINGECKO_API_KEY
npx tsx scripts/setup-devnet.ts # server key, test USDC and test tokens, program config
npm run dev                     # http://localhost:3000
```

`setup-devnet.ts` writes the test mints to `src/lib/devnet.json` and the server key to `.env.local`. To deploy your own copy of the program, run `program/deploy-devnet.sh` with a funded devnet wallet and update the program id.

| Variable | Needed for |
|---|---|
| `COINGECKO_API_KEY` | CoinGecko Pro API (Analyst plan). Without it the app uses the public keyless API |
| `SERVER_SECRET` | Server key (base58): signs prices, mints test tokens, settles rounds, runs bots |
| `SOLANA_RPC_URL`, `NEXT_PUBLIC_SOLANA_RPC_URL` | Optional faster devnet RPC (the public one rate-limits) |

### Tests

| Script | What it checks |
|---|---|
| `app/scripts/e2e-local.ts` | A full 3-player game on a local validator, 21 rule checks: deposit size, payments without the price authority rejected, outbid refund, bid split, hand raise, auto-paid dues, only the taker can claim, withdrawals, empty vault at the end |
| `app/scripts/api-local-test.ts` | The app's server routes: faucet, CoinGecko-priced payment co-signing, round settlement, claim |
| `app/scripts/devnet-bot-test.ts` | A full game on devnet against two practice bots, through the live API |

---

## Project layout

```
program/                     Anchor program (Rust) and devnet deploy script
app/                         Next.js app
  src/lib/rotera.ts          shared client for the program (PDAs, instructions)
  src/lib/coingecko.ts       CoinGecko client (server only)
  src/lib/bots.ts            practice bots and their CoinGecko-based strategy
  src/app/api/               market, chart, pay-tx, faucet, crank, rooms, bots
  scripts/                   tests, devnet setup and demo scripts
video/                       script that records the demo video
docs/screenshots/            screenshots used in this README
```

---

## Limits

- **Devnet only, test tokens.** The program has not been audited.
- **Prices are vouched for by the app's server**, which co-signs the CoinGecko price. Players trust that key.
- **Randomness is a future slot hash.** Fine for a game demo; a verifiable randomness service (e.g. Switchboard) is the upgrade.
- **The deposit is large by design:** players lock almost the whole commitment up front. Taking early means getting the bag early, not borrowing.
- **The pot can lose value.** The taker carries that risk.
- **The public devnet RPC rate-limits.** Under heavy use, a dedicated RPC keeps the game smooth.

## Roadmap

- **Agent-ready:** a CLI and MCP server so AI agents can join rooms, read the pot's CoinGecko charts and bid on their own. The bots' decision logic is already a separate module.
- **Verifiable randomness** for the draw.
- **Mainnet** with real tokens, swapping payments through Jupiter.
