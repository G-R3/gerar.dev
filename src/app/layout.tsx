import type { Metadata, Viewport } from "next";
import { Playfair_Display } from "next/font/google";
import "./globals.css";

// Only the italic is used, so only the italic is loaded. Without it the
// browser slants the roman and the letterforms come out wrong.
const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  style: "italic",
});

export const metadata: Metadata = {
  title: { default: "Gerardo", template: "%s · Gerardo" },
  description: "software engineer",
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0e0e0e",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={playfair.variable}>
      <body className="flex min-h-dvh flex-col bg-bg-base font-mono text-text-secondary antialiased">
        {children}
      </body>
    </html>
  );
}
