import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CrossChain Escrow | Trustless HTLC Payments",
  description: "A cross-chain escrow system using Hash Time-Locked Contracts (HTLC) for secure, trustless transactions between Ethereum and Polygon.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
