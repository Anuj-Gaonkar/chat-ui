import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

const TITLE = "HDFC Bank";
const DESCRIPTION = "Tap to chat with HDFC Bank about your account.";

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");

  return {
    metadataBase: new URL(`${proto}://${host}`),
    title: TITLE,
    description: DESCRIPTION,

    icons: { icon: "/dev/dp/webchat/favicon.ico" },

    other: { "theme-color": "#f1f0fa" },
    openGraph: { title: TITLE, description: DESCRIPTION, type: "website", siteName: TITLE },
    twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
