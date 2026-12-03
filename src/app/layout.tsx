import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Impulse Social",
  description: "Programação de posts dos clientes da Impulse",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased min-h-screen">
        <header className="border-b border-white/10 bg-[#1d2125]/95 sticky top-0 z-30 backdrop-blur">
          <div className="mx-auto max-w-7xl px-4 h-12 flex items-center gap-6">
            <Link href="/" className="font-bold text-white tracking-tight">
              Impulse <span className="text-orange-400">Social</span>
            </Link>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
