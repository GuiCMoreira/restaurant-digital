import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import ServerStatus from "@/components/ServerStatus";
import Navbar from "@/components/Navbar";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "RestaurantOS",
  description: "Cardápio digital do restaurante",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="font-sans antialiased bg-linen text-[#1A1A1A]">
        <Navbar />
        {children}
        <ServerStatus />
      </body>
    </html>
  );
}
