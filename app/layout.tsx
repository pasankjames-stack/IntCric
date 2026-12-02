import type { Metadata, Viewport } from "next";
import BottomNav from "@/components/BottomNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "IntCric",
  description: "Live men's Test, ODI and first-class cricket from the Test nations.",
  appleWebApp: { capable: true, title: "IntCric", statusBarStyle: "default" },
  // iOS still needs the old Apple tag to open as a full-screen app straight away.
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NZ">
      <body className="font-sans antialiased">
        {/* Solid white strip behind the phone's status bar, so titles never scroll under it blurred. */}
        <div aria-hidden className="fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-white" />
        <main className="mx-auto max-w-2xl px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1.25rem)]">{children}</main>
        <BottomNav />
      </body>
    </html>
  );
}
