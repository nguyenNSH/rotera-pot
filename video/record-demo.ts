// Plays a full Rotera Pot game on the live app with a burner wallet and records it (Playwright video).
// Writes raw.webm plus segments.json (which parts are waiting time, to be sped up when editing).
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright";

const APP = process.env.APP || "https://rotera-pot.vercel.app";
const OUT = path.resolve(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

type Seg = { from: number; to: number; speed: number; label: string };
const segs: Seg[] = [];
let t0 = 0;
const now = () => (Date.now() - t0) / 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function caption(page: Page, title: string, sub = "") {
  await page.evaluate(
    ([t, s]) => {
      let el = document.getElementById("__cap");
      if (!el) {
        el = document.createElement("div");
        el.id = "__cap";
        el.style.cssText =
          "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;max-width:1040px;padding:14px 22px;border-radius:16px;background:rgba(10,10,18,.92);border:1px solid #c6ff3d;color:#ececf4;font:600 22px/1.35 system-ui,sans-serif;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.6)";
        document.body.appendChild(el);
      }
      el.innerHTML = `<div>${t}</div>${s ? `<div style="font-weight:400;font-size:16px;color:#9b9bb4;margin-top:4px">${s}</div>` : ""}`;
    },
    [title, sub],
  );
}

/** Run a waiting step and mark it to be fast-forwarded in the edit. */
async function fastForward(page: Page, label: string, fn: () => Promise<unknown>, speed = 8) {
  await caption(page, `⏩ ${label}`, "fast-forwarded");
  const from = now();
  await fn();
  segs.push({ from, to: now(), speed, label });
}

async function card(page: Page, html: string, ms: number) {
  await page.setContent(
    `<html><body style="margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(900px 500px at 20% 0%,#1d1030,transparent 60%),#0b0b12;color:#ececf4;font-family:system-ui,sans-serif">${html}</body></html>`,
  );
  await sleep(ms);
}

async function textVisible(page: Page, re: RegExp, timeout: number) {
  await page.waitForFunction(([src, flags]) => new RegExp(src, flags + "i").test(document.body.innerText), [re.source, re.flags], {
    timeout,
    polling: 1000,
  });
}

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: OUT, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  t0 = Date.now();
  try {
    await play(page);
  } finally {
    const total = now();
    await context.close();
    await browser.close();
    const video = fs
      .readdirSync(OUT)
      .filter((f) => f.endsWith(".webm") && f !== "raw.webm")
      .map((f) => path.join(OUT, f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    if (video) fs.renameSync(video, path.join(OUT, "raw.webm"));
    fs.writeFileSync(path.join(OUT, "segments.json"), JSON.stringify({ total, segs }, null, 2));
    console.log("recorded", total.toFixed(0), "s;", segs.length, "fast-forward segments");
  }
}

async function play(page: Page) {

  // 1. Title
  await card(
    page,
    `<div style="text-align:center"><div style="display:inline-grid;place-items:center;width:84px;height:84px;border-radius:20px;background:#c6ff3d;color:#000;font-size:56px;font-weight:900">R</div>
     <h1 style="font-size:64px;margin:22px 0 6px">Rotera <span style="color:#c6ff3d">Pot</span></h1>
     <p style="font-size:26px;color:#c9c9d8;margin:0">A PvP pot game on rotating savings circle rules</p>
     <p style="font-size:18px;color:#9b9bb4;margin-top:18px">Solana devnet · prices, charts and liquidity by CoinGecko API</p></div>`,
    4500,
  );
  await card(
    page,
    `<div style="max-width:900px;font-size:26px;line-height:1.6">
     <div style="color:#c6ff3d;font-weight:700;margin-bottom:10px">How it works</div>
     <div>1. Everyone locks one deposit and chips in every round, in any listed token.</div>
     <div>2. The pot is a bag of tokens, live-priced by CoinGecko.</div>
     <div>3. Bid USDC to take it while it pumps, or wait and collect interest.</div>
     <div>4. The taker gets exactly the tokens in the pot.</div></div>`,
    6000,
  );

  // 2. Lobby
  await page.goto(APP, { waitUntil: "networkidle" });
  await textVisible(page, /FARTCOIN/, 60_000);
  await caption(page, "Every playable token, priced live by CoinGecko", "Only tokens whose real Solana pool has ≥ $400k liquidity (±2% depth ≈ $2,000)");
  await page.mouse.wheel(0, 380);
  await sleep(5000);
  await page.mouse.wheel(0, -380);

  // 3. Burner wallet + faucet
  await caption(page, "No wallet needed: a devnet burner wallet", "Phantom, Solflare and Backpack work too");
  await page.getByRole("button", { name: /Select Wallet/i }).first().click();
  await sleep(1200);
  await page.getByRole("dialog").getByRole("button", { name: /Burner Wallet/i }).first().click();
  await sleep(2500);
  await caption(page, "Get test USDC and test tokens", "Each test token mirrors a real Solana token: same price and chart on CoinGecko");
  await page.getByRole("button", { name: /Get test tokens/i }).click();
  await fastForward(page, "Faucet sending test tokens", () => textVisible(page, /Sent 300 test USDC/, 90_000), 4);
  await sleep(2500);

  // 4. Create a room
  await page.getByRole("link", { name: /Create room/i }).first().click();
  await textVisible(page, /What each seat gets/, 30_000);
  await page.fill("#name", "Demo pot");
  await page.fill("#size", "3");
  await page.selectOption("#len", "1");
  await page.fill("#v", "5");
  await page.fill("#r", "1");
  await caption(page, "Create a room: 3 players, $5 per round, $1 interest", "Deposit = (N − 1) × (V + r). Take early and you pay interest, take late and you collect it");
  await sleep(6000);
  await page.getByRole("button", { name: /^Create room$/ }).click();
  await fastForward(page, "Creating the room on Solana", () => page.waitForURL(/\/room\//, { timeout: 90_000 }), 4);
  await textVisible(page, /Fill .* with bots/, 60_000);

  // 5. Bots
  await caption(page, "Practising alone? Fill the empty seats with bots", "Bots read CoinGecko: they pay with their weakest token and bid when the pot pumps");
  await sleep(3500);
  await page.getByRole("button", { name: /Fill .* with bots/ }).click();
  await fastForward(page, "Bots joining", () => textVisible(page, /Round 1 of 3/, 120_000), 6);

  // 6. Round 1: pay, watch the pot, bid
  await caption(page, "Chip in with any token, priced live by CoinGecko", "The server prices the token and co-signs; the Solana program checks the signature");
  await sleep(2500);
  await page.getByRole("button", { name: /^Pay \$/ }).click();
  await textVisible(page, /Chip in with .*: done/, 90_000);
  await fastForward(page, "Bots chipping in", () => textVisible(page, /Pot this round[\s\S]*\$1[0-9]\./, 60_000).catch(() => undefined), 4);
  await caption(page, "The pot is a bag of tokens. Watch each token's real chart", "Candles: real Solana pool OHLCV from the CoinGecko API");
  await sleep(6000);
  await page.fill('input[aria-label="Bid in USDC"]', "1");
  await caption(page, "Bid USDC to take this pot", "Public bid. If someone outbids you, you are refunded at once. The winning bid is split among players still waiting");
  await page.getByRole("button", { name: /^Bid$/ }).click();
  await textVisible(page, /Bid: done|Bid:/, 60_000);
  await sleep(4000);
  await fastForward(page, "Round 1 timer", () => textVisible(page, /Round 2 of 3/, 180_000), 10);

  // 7. Settlement + claim
  await caption(page, "Round settled on Solana: the highest bid takes the pot", "Unpaid dues come out of deposits automatically. No bids? A raised hand, else a random draw from a future slot hash");
  await sleep(5000);

  for (const [round, token] of [
    [2, "POPCAT"],
    [3, "JUP"],
  ] as const) {
    const claim = page.getByRole("button", { name: /Claim to my wallet/ });
    if (await claim.count()) {
      await caption(page, "You took the pot: claim the bag to your wallet", "You get exactly the tokens that were paid in. Pump or dump, it's yours");
      await sleep(2500);
      await claim.first().click();
      await textVisible(page, /Claim round \d: done/, 90_000).catch(() => undefined);
      await sleep(2500);
    }
    await page.selectOption('select[aria-label="Token to pay with"]', token);
    await caption(page, `Round ${round}: chip in again, this time with ${token}`, "Already took a pot? You owe V + r: the interest goes to players who wait");
    await sleep(2500);
    const pay = page.getByRole("button", { name: /^Pay \$/ });
    if (await pay.count()) {
      await pay.click();
      await textVisible(page, /Chip in with .*: done/, 90_000).catch(() => undefined);
    }
    await sleep(3000);
    await fastForward(
      page,
      `Round ${round} timer`,
      () => textVisible(page, round === 2 ? /Round 3 of 3/ : /Game over|Finished/, 200_000),
      10,
    );
  }

  // 8. End of game
  const claim = page.getByRole("button", { name: /Claim to my wallet/ });
  if (await claim.count()) {
    await claim.first().click();
    await textVisible(page, /Claim round \d: done/, 90_000).catch(() => undefined);
  }
  await page.mouse.wheel(0, 500);
  await caption(page, "Game over: every player took one pot", "History shows who took each round and how. The rest of the deposit plus bid fees can be withdrawn");
  await sleep(6000);
  await page.mouse.wheel(0, -500);
  const withdraw = page.getByRole("button", { name: /^Withdraw$/ });
  if (await withdraw.count()) {
    await withdraw.click();
    await textVisible(page, /Withdraw: done/, 90_000).catch(() => undefined);
    await sleep(3000);
  }

  // 9. Closing card
  await card(
    page,
    `<div style="max-width:980px;font-size:24px;line-height:1.7">
     <div style="font-size:44px;font-weight:800;margin-bottom:12px">Rotera <span style="color:#c6ff3d">Pot</span></div>
     <div><b style="color:#c6ff3d">CoinGecko API:</b> live prices, 24h change, pool liquidity, OHLCV charts, payment pricing, bot strategy</div>
     <div><b style="color:#c6ff3d">Solana:</b> Anchor program holds deposits and pots, enforces bids, draws and payouts</div>
     <div style="margin-top:18px;color:#9b9bb4">rotera-pot.vercel.app · github.com/nguyenNSH/rotera-pot</div>
     <div style="color:#9b9bb4;font-size:18px">Data by CoinGecko API · Solana devnet · not financial advice</div></div>`,
    6000,
  );
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
