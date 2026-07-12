import { Inter_Tight, JetBrains_Mono, Source_Serif_4 } from "next/font/google";

export const interTight = Inter_Tight({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter-tight",
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains",
});

export const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  display: "swap",
  style: ["italic", "normal"],
  variable: "--font-source-serif",
});
