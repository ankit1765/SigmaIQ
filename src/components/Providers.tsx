"use client";

import { ModeProvider } from "@/components/ModeProvider";

export function Providers({ children }: { children: React.ReactNode }) {
  return <ModeProvider>{children}</ModeProvider>;
}
