import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RentalAI | Smarter Renting",
  description: "AI-assisted rental property marketplace prototype"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
