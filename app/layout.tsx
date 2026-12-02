import type { Metadata, Viewport } from "next";
import BottomNav from "@/components/BottomNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "IntCric",
  description: "Live men's Test, ODI and first-class cricket from the Test nations.",
  appleWebApp: { capable: true, title: "IntCric", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#020617",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NZ">
      <body className="min-h-dvh font-sans antialiased">
        <main className="mx-auto max-w-2xl px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">{children}</main>
        <BottomNav />
      </body>
    </html>
  );
}
