/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/rotera_pot.json`.
 */
export type RoteraPot = {
  "address": "EMKGuoXgcAQimZ1x55Vjm5beENTgRW8jPbX7vxWC51CA",
  "metadata": {
    "name": "roteraPot",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Rotera Pot: a PvP game on the rules of a rotating savings circle"
  },
  "instructions": [
    {
      "name": "bid",
      "docs": [
        "Public USDC bid for this round's pot. The previous top bidder is refunded in the same transaction."
      ],
      "discriminator": [
        199,
        56,
        85,
        38,
        146,
        243,
        37,
        158
      ],
      "accounts": [
        {
          "name": "player",
          "writable": true,
          "signer": true
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "playerUsdc",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "circle"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "prevBidderUsdc",
          "docs": [
            "USDC account of the previous top bidder, for the refund. Omit when there is no previous bid",
            "or when the player is raising their own bid."
          ],
          "writable": true,
          "optional": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "claim",
      "docs": [
        "The taker pulls one token of the pot into their wallet (call once per token in the pot)."
      ],
      "discriminator": [
        62,
        198,
        214,
        193,
        213,
        159,
        108,
        210
      ],
      "accounts": [
        {
          "name": "taker",
          "writable": true,
          "signer": true
        },
        {
          "name": "circle",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        },
        {
          "name": "round"
        },
        {
          "name": "mint"
        },
        {
          "name": "roundVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "round"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "takerToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "taker"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "roundIndex",
          "type": "u8"
        }
      ]
    },
    {
      "name": "createCircle",
      "discriminator": [
        186,
        99,
        49,
        131,
        31,
        51,
        13,
        198
      ],
      "accounts": [
        {
          "name": "creator",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "creator"
              },
              {
                "kind": "arg",
                "path": "id"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "circle"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "id",
          "type": "u64"
        },
        {
          "name": "name",
          "type": "string"
        },
        {
          "name": "size",
          "type": "u8"
        },
        {
          "name": "contribution",
          "type": "u64"
        },
        {
          "name": "interest",
          "type": "u64"
        },
        {
          "name": "roundSecs",
          "type": "u32"
        }
      ]
    },
    {
      "name": "initConfig",
      "docs": [
        "One-time setup: which USDC mint the game uses and which key co-signs token prices."
      ],
      "discriminator": [
        23,
        235,
        115,
        232,
        168,
        96,
        1,
        231
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "priceAuthority",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "joinCircle",
      "docs": [
        "Lock the one-time deposit and take a seat. The game starts when the last seat fills."
      ],
      "discriminator": [
        231,
        168,
        235,
        18,
        99,
        12,
        22,
        7
      ],
      "accounts": [
        {
          "name": "player",
          "writable": true,
          "signer": true
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "playerUsdc",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "circle"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "leaveCircle",
      "docs": [
        "Leave before the game starts and get the deposit back."
      ],
      "discriminator": [
        90,
        250,
        45,
        116,
        132,
        126,
        209,
        126
      ],
      "accounts": [
        {
          "name": "player",
          "writable": true,
          "signer": true
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "playerUsdc",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "circle"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "pay",
      "docs": [
        "Pay into the current round's pot with any token. `usd_value` (6 decimals, like USDC) is the",
        "CoinGecko value of `amount`, vouched for by the price authority's signature on this transaction."
      ],
      "discriminator": [
        119,
        18,
        216,
        65,
        192,
        117,
        122,
        220
      ],
      "accounts": [
        {
          "name": "player",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "priceAuthority",
          "docs": [
            "The app server key that vouches for `usd_value` (CoinGecko price) by co-signing."
          ],
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        },
        {
          "name": "round",
          "writable": true
        },
        {
          "name": "mint"
        },
        {
          "name": "playerToken",
          "writable": true
        },
        {
          "name": "roundVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "round"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "roundIndex",
          "type": "u8"
        },
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "usdValue",
          "type": "u64"
        }
      ]
    },
    {
      "name": "raiseHand",
      "docs": [
        "Say \"I want this pot\" without paying a fee. Used when nobody bids."
      ],
      "discriminator": [
        195,
        192,
        97,
        159,
        186,
        38,
        72,
        19
      ],
      "accounts": [
        {
          "name": "player",
          "signer": true
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "requestDraw",
      "docs": [
        "Anyone can close a finished round. It fixes a future slot whose hash will pick the taker."
      ],
      "discriminator": [
        22,
        180,
        8,
        81,
        47,
        21,
        86,
        159
      ],
      "accounts": [
        {
          "name": "cranker",
          "signer": true
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "setPriceAuthority",
      "discriminator": [
        51,
        241,
        68,
        137,
        206,
        207,
        244,
        107
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "priceAuthority",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "settle",
      "docs": [
        "Anyone can settle once the draw slot has passed: pick the taker, split the winning bid,",
        "pull unpaid dues from deposits into the pot, then open the next round."
      ],
      "discriminator": [
        175,
        42,
        185,
        87,
        144,
        131,
        102,
        212
      ],
      "accounts": [
        {
          "name": "cranker",
          "writable": true,
          "signer": true
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        },
        {
          "name": "round",
          "writable": true
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "circle"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "roundUsdcVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "round"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "slotHashes"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "roundIndex",
          "type": "u8"
        }
      ]
    },
    {
      "name": "withdraw",
      "docs": [
        "After the last round: take back what is left of the deposit plus bid fees received."
      ],
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "player",
          "writable": true,
          "signer": true
        },
        {
          "name": "circle",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  105,
                  114,
                  99,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "circle.creator",
                "account": "circle"
              },
              {
                "kind": "account",
                "path": "circle.id",
                "account": "circle"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "playerUsdc",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "circle"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "circle",
      "discriminator": [
        27,
        59,
        8,
        117,
        62,
        199,
        222,
        252
      ]
    },
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "round",
      "discriminator": [
        87,
        127,
        165,
        51,
        73,
        78,
        116,
        174
      ]
    }
  ],
  "events": [
    {
      "name": "roundSettled",
      "discriminator": [
        249,
        225,
        66,
        54,
        157,
        200,
        234,
        222
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "badSize",
      "msg": "Size must be between 3 and 12 players"
    },
    {
      "code": 6001,
      "name": "badAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6002,
      "name": "badRoundLength",
      "msg": "Round length must be between 2 seconds and 2 hours"
    },
    {
      "code": 6003,
      "name": "nameTooLong",
      "msg": "Name is longer than 32 bytes"
    },
    {
      "code": 6004,
      "name": "overflow",
      "msg": "Math overflow"
    },
    {
      "code": 6005,
      "name": "notOpen",
      "msg": "This room is not open for joining"
    },
    {
      "code": 6006,
      "name": "alreadyJoined",
      "msg": "Already in this room"
    },
    {
      "code": 6007,
      "name": "full",
      "msg": "Room is full"
    },
    {
      "code": 6008,
      "name": "notMember",
      "msg": "Not a player in this room"
    },
    {
      "code": 6009,
      "name": "notActive",
      "msg": "Room is not active"
    },
    {
      "code": 6010,
      "name": "wrongRound",
      "msg": "Wrong round"
    },
    {
      "code": 6011,
      "name": "roundClosed",
      "msg": "This round is closed"
    },
    {
      "code": 6012,
      "name": "roundStillOpen",
      "msg": "This round has not ended yet"
    },
    {
      "code": 6013,
      "name": "alreadyTaken",
      "msg": "Player already took a pot"
    },
    {
      "code": 6014,
      "name": "bidTooLow",
      "msg": "Bid must be higher than the current top bid"
    },
    {
      "code": 6015,
      "name": "wrongRefundAccount",
      "msg": "Refund account does not belong to the previous top bidder"
    },
    {
      "code": 6016,
      "name": "drawAlreadyRequested",
      "msg": "Draw already requested"
    },
    {
      "code": 6017,
      "name": "drawNotRequested",
      "msg": "Draw not requested yet"
    },
    {
      "code": 6018,
      "name": "drawNotReady",
      "msg": "Draw slot not reached yet"
    },
    {
      "code": 6019,
      "name": "nobodyLeft",
      "msg": "Nobody left to take the pot"
    },
    {
      "code": 6020,
      "name": "notSettled",
      "msg": "Round not settled yet"
    },
    {
      "code": 6021,
      "name": "notTaker",
      "msg": "Only this round's taker can claim"
    },
    {
      "code": 6022,
      "name": "nothingToClaim",
      "msg": "Nothing to claim"
    },
    {
      "code": 6023,
      "name": "notFinished",
      "msg": "Room is not finished"
    },
    {
      "code": 6024,
      "name": "alreadyWithdrawn",
      "msg": "Already withdrawn"
    },
    {
      "code": 6025,
      "name": "badSysvar",
      "msg": "Wrong sysvar account"
    }
  ],
  "types": [
    {
      "name": "circle",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "id",
            "type": "u64"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "name",
            "type": "string"
          },
          {
            "name": "size",
            "docs": [
              "N players = N rounds."
            ],
            "type": "u8"
          },
          {
            "name": "contribution",
            "docs": [
              "V: USD (6 decimals) each player pays per round."
            ],
            "type": "u64"
          },
          {
            "name": "interest",
            "docs": [
              "r: extra USD per round paid by players who already took."
            ],
            "type": "u64"
          },
          {
            "name": "roundSecs",
            "type": "u32"
          },
          {
            "name": "depositEach",
            "docs": [
              "(N - 1) * (V + r)"
            ],
            "type": "u64"
          },
          {
            "name": "joined",
            "type": "u8"
          },
          {
            "name": "status",
            "type": "u8"
          },
          {
            "name": "round",
            "docs": [
              "Current round, 1-based (0 before start)."
            ],
            "type": "u8"
          },
          {
            "name": "roundEnd",
            "type": "i64"
          },
          {
            "name": "drawSlot",
            "type": "u64"
          },
          {
            "name": "topBid",
            "type": "u64"
          },
          {
            "name": "topBidder",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "members",
            "type": {
              "array": [
                {
                  "defined": {
                    "name": "member"
                  }
                },
                12
              ]
            }
          }
        ]
      }
    },
    {
      "name": "config",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "priceAuthority",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "member",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "wallet",
            "type": "pubkey"
          },
          {
            "name": "deposit",
            "docs": [
              "USDC (6 decimals) still locked as deposit."
            ],
            "type": "u64"
          },
          {
            "name": "credit",
            "docs": [
              "Bid fees received from players who paid to take earlier."
            ],
            "type": "u64"
          },
          {
            "name": "takenRound",
            "docs": [
              "Round in which this player took the pot (0 = not yet)."
            ],
            "type": "u8"
          },
          {
            "name": "paidUsd",
            "docs": [
              "USD value (6 decimals) paid in `paid_round`."
            ],
            "type": "u64"
          },
          {
            "name": "paidRound",
            "type": "u8"
          },
          {
            "name": "handRound",
            "docs": [
              "Round in which the player raised a hand."
            ],
            "type": "u8"
          },
          {
            "name": "withdrawn",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "round",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "circle",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u8"
          },
          {
            "name": "taker",
            "type": "pubkey"
          },
          {
            "name": "settled",
            "type": "bool"
          },
          {
            "name": "potUsd",
            "docs": [
              "USD value (6 decimals) of everything paid into this pot, at the time it was paid."
            ],
            "type": "u64"
          },
          {
            "name": "autoPaidUsd",
            "type": "u64"
          },
          {
            "name": "winningBid",
            "type": "u64"
          },
          {
            "name": "settledAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "roundSettled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "circle",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u8"
          },
          {
            "name": "taker",
            "type": "pubkey"
          },
          {
            "name": "winningBid",
            "type": "u64"
          },
          {
            "name": "autoPaidUsd",
            "type": "u64"
          }
        ]
      }
    }
  ]
};
