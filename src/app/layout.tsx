import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Brouzouf",
  description: "Les paris sportifs entre amis, sans argent réel.",
  appleWebApp: { capable: true, title: "Brouzouf", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#15803d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-stone-50 text-stone-900">
        <main className="mx-auto flex min-h-full max-w-md flex-col gap-6 px-4 py-6">
          {children}
        </main>
      </body>
    </html>
  );
}
