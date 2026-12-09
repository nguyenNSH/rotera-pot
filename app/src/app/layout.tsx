import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Providers from "./providers";
import Header from "@/components/Header";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Rotera Pot",
  description: "A PvP pot game on the rules of a rotating savings circle. Watch the pot's charts, bid to take it.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Providers>
          <Header />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
          <footer className="mx-auto w-full max-w-6xl px-4 py-6 text-xs text-muted">
            Prices, charts and liquidity: data by{" "}
            <a className="underline hover:text-text" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
              CoinGecko API
            </a>
            . Runs on Solana devnet with test tokens that mirror real tokens. Not financial advice.
          </footer>
        </Providers>
      </body>
    </html>
  );
}
