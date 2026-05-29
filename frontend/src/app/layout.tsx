import type { Metadata } from "next";
import { Roboto } from "next/font/google";
import "./globals.css";
import { TopNav } from "@/components/top-nav";
import { Footer } from "@/components/footer";
import { AuthProvider } from "@/lib/auth-context";

const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "700", "900"],
});

export const metadata: Metadata = {
  title: "Motorola Sales Training",
  description:
    "Training and assistance platform for Motorola sales agents — modules, quizzes, and a knowledge-base WhatsApp bot.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${roboto.variable} h-full`}>
      <body className="min-h-full flex flex-col bg-ink-950 text-mute-50">
        <AuthProvider>
          <TopNav />
          <main className="flex flex-1 flex-col">{children}</main>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
