import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LemonSqueezy Exit Kit",
  description:
    "Migrate products, subscribers, license keys, and webhook logic from Lemon Squeezy to Creem, Polar, or Paddle.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
