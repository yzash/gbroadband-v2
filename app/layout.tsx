import type { Metadata } from "next";
import "./globals.css";
import { interTight, jetbrainsMono, sourceSerif } from "./fonts";
import { RoleProvider } from "@/components/RoleContext";
import { ToastProvider } from "@/components/ToastContext";
import { DemoModeProvider } from "@/components/DemoModeContext";
import { Shell } from "@/components/Shell";
import { defaultDemoMode, liveKeyAvailable } from "@/lib/config";

export const metadata: Metadata = {
  title: "Globe · SDAL Platform",
  description:
    "Sense → Decide → Act → Learn — broadband intelligence demonstration environment.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const serverMode = defaultDemoMode();
  const liveAvailable = liveKeyAvailable();

  return (
    <html
      lang="en"
      className={`${interTight.variable} ${jetbrainsMono.variable} ${sourceSerif.variable}`}
    >
      <body>
        <DemoModeProvider serverMode={serverMode} liveAvailable={liveAvailable}>
          <RoleProvider>
            <ToastProvider>
              <Shell>{children}</Shell>
            </ToastProvider>
          </RoleProvider>
        </DemoModeProvider>
      </body>
    </html>
  );
}
