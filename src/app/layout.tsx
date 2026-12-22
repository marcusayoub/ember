import type { Metadata, Viewport } from "next";
import "@fontsource-variable/nunito";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "./globals.css";
import { copy } from "@/copy";
import { SwRegister } from "@/components/shell/SwRegister";

export const metadata: Metadata = {
  title: copy.app.name,
  description: copy.app.description,
  applicationName: copy.app.name,
  appleWebApp: { capable: true, title: copy.app.shortName, statusBarStyle: "black" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#14181b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="bg-bg font-body text-body text-text antialiased">
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
