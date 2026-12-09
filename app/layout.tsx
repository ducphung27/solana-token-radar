import type { Metadata } from "next";
import SolanaWalletProvider from "@/components/WalletProvider";
import "./globals.css";
import "@solana/wallet-adapter-react-ui/styles.css";

export const metadata: Metadata = {
  title: "Solana Token Radar",
  description: "Explore Solana DEX markets with CoinGecko onchain data.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <SolanaWalletProvider>{children}</SolanaWalletProvider>
      </body>
    </html>
  );
}
