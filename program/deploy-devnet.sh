#!/usr/bin/env bash
# Deploy (or upgrade) the Rotera Pot program on Solana devnet with the deploy wallet in ~/.config/solana/id.json.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.avm/bin:$PATH"
anchor build
solana program deploy -u devnet \
  --program-id target/deploy/rotera_pot-keypair.json \
  --max-len 460000 \
  target/deploy/rotera_pot.so
