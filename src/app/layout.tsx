import type { Metadata, Viewport } from "next";
import "@fontsource-variable/montserrat";
import "@fontsource-variable/cormorant-garamond";
import "@fontsource-variable/cormorant-garamond/wght-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Grace In Design", template: "%s · Grace In Design" },
  description:
    "Interior design, Aging In Place and project management in Atlanta. Certified Aging-in-Place Specialists.",
  metadataBase: new URL(process.env.BASE_URL || "http://localhost:5000"),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1a2238" };

// Google Analytics / Tag Manager load on public pages only: see src/components/site/SiteFrame.tsx (IDs set in Admin → Site settings → Google & SEO).

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // LastPass adds attributes to <html> before hydration. Keep suppression
    // scoped to this element; mismatches in application children still warn.
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      {/* Extensions such as Grammarly add body attributes before hydration.
          Suppress only this element's attribute warning, not child mismatches. */}
      <body suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
