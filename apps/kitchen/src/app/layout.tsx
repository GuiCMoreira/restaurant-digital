import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import ServerStatus from "@/components/ServerStatus";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "RestaurantOS | Cozinha",
  description: "Painel da cozinha em tempo real",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="font-sans antialiased">
        {children}
        <ServerStatus />
      </body>
    </html>
  );
}
