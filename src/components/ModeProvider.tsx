"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { X } from "lucide-react";
import { type AppMode, isAgentPath } from "@/lib/app-mode";
import { getStoredUserId } from "@/lib/session";

const AGENT_HINT_KEY = "sigmaiq-agent-hint";

type ModeContextValue = {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  ready: boolean;
};

const ModeContext = createContext<ModeContextValue>({
  mode: "consumer",
  setMode: () => undefined,
  ready: false,
});

export function useAppMode() {
  return useContext(ModeContext);
}

function ModeBar({
  mode,
  onChange,
}: {
  mode: AppMode;
  onChange: (mode: AppMode) => void;
}) {
  const [hintDismissed, setHintDismissed] = useState(true);

  useEffect(() => {
    try {
      setHintDismissed(localStorage.getItem(AGENT_HINT_KEY) === "dismissed");
    } catch {
      setHintDismissed(false);
    }
  }, []);

  function dismissHint() {
    setHintDismissed(true);
    try {
      localStorage.setItem(AGENT_HINT_KEY, "dismissed");
    } catch {
      // The hint simply shows again next visit.
    }
  }

  return (
    <div className="relative z-[1200] w-full bg-[#0b1220] text-white">
      <div className="flex h-10 w-full items-center gap-3 px-4 sm:px-6">
        <Link href={mode === "agent" ? "/dashboard" : "/browse"} className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-[#28A3B3] text-[11px] font-bold text-white">
            Σ
          </span>
          <span className="text-[12px] font-semibold tracking-[0.08em]">
            SIGMA<span className="text-[#28A3B3]">IQ</span>
          </span>
        </Link>

        <div
          role="tablist"
          aria-label="App mode"
          className="ml-2 inline-flex rounded-md border border-white/15 bg-black/30 p-0.5"
        >
          {(
            [
              ["consumer", "Consumer App"],
              ["agent", "Agent View"],
            ] as const
          ).map(([value, label]) => {
            const active = mode === value;
            const showHint = value === "agent" && mode === "consumer" && !hintDismissed;
            return (
              <div key={value} className="relative">
              <button
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => {
                  if (showHint) dismissHint();
                  onChange(value);
                }}
                className={`rounded-[5px] px-3 py-1 text-[11px] font-semibold tracking-wide transition ${
                  active
                    ? "bg-[#28A3B3] text-white shadow"
                    : "text-white/65 hover:text-white"
                }`}
              >
                {label}
              </button>
              {showHint ? (
                <div
                  role="dialog"
                  aria-label="Tip: new feature for agents"
                  className="absolute left-0 top-full z-10 mt-3 flex w-max items-center gap-2 rounded-md bg-white py-2 pr-2 pl-3 text-[13px] font-semibold text-slate-900 shadow-xl"
                >
                  <span aria-hidden className="absolute -top-1.5 left-8 size-3 rotate-45 bg-white" />
                  <span>Check out new feature for Agents!</span>
                  <button
                    type="button"
                    aria-label="Dismiss tip"
                    onClick={dismissHint}
                    className="grid size-5 place-items-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </div>
              ) : null}
              </div>
            );
          })}
        </div>

        <div className="ml-auto hidden text-[10px] uppercase tracking-[0.16em] text-white/45 sm:block">
          {mode === "agent" ? "Realtor intelligence layer" : "Buyer browse experience"}
        </div>
      </div>
    </div>
  );
}

export function ModeProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  // The mode follows the page, never a saved preference: the site always opens in the consumer
  // app on the home page, and Agent View is simply the dashboard.
  const mode: AppMode = isAgentPath(pathname) ? "agent" : "consumer";

  useEffect(() => setReady(true), []);

  const setMode = useCallback(
    (next: AppMode) => {
      if (next === "agent") {
        if (!isAgentPath(pathname)) router.push("/dashboard");
      } else if (isAgentPath(pathname)) {
        router.push(getStoredUserId() ? "/browse" : "/");
      }
    },
    [pathname, router],
  );

  const value = useMemo(
    () => ({ mode, setMode, ready }),
    [mode, setMode, ready],
  );

  return (
    <ModeContext.Provider value={value}>
      <ModeBar mode={mode} onChange={setMode} />
      {children}
    </ModeContext.Provider>
  );
}
