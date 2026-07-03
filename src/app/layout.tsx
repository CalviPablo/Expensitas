import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Expensitas",
  description: "Analisis orientativo de expensas para propietarios e inquilinos.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
