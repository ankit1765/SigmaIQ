"use client";
import { withBase } from "@/lib/base-path";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { useAppMode } from "@/components/ModeProvider";
import { setStoredUserId, useSessionUser } from "@/lib/session";

type User = {
  id: string;
  name: string;
  avatar_color: string;
};

type HeaderSearch = {
  value: string;
  onChange: (value: string) => void;
};

export function AppShell({
  children,
  variant = "consumer",
  search,
  fullScreen = false,
}: {
  children: React.ReactNode;
  /** @deprecated Prefer the global mode switch; kept for page call sites. */
  variant?: "consumer" | "admin";
  /** Controls the header search box (Map Search page). */
  search?: HeaderSearch;
  /** Fill the viewport below the mode bar, with the footer pinned (map page). */
  fullScreen?: boolean;
}) {
  const { mode } = useAppMode();
  const agent = mode === "agent" || variant === "admin";

  if (agent) {
    return (
      <div
        className={`bg-white text-slate-900 ${
          fullScreen
            ? "min-h-[calc(100dvh-40px)] lg:flex lg:h-[calc(100dvh-40px)] lg:flex-col lg:overflow-hidden"
            : "min-h-[calc(100vh-40px)]"
        }`}
      >
        <main className={fullScreen ? "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col" : undefined}>{children}</main>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col bg-white text-[#333] ${
        fullScreen ? "h-[calc(100vh-40px)] overflow-hidden" : "min-h-[calc(100vh-40px)]"
      }`}
    >
      <ConsumerHeader search={search} />
      <main className={fullScreen ? "relative min-h-0 flex-1" : "flex-1"}>
        {children}
      </main>
      <ConsumerFooter />
    </div>
  );
}

function ExistingApplicationLogo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-1.5 text-white">
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M3.5 10.5 12 3.5l8.5 7V20a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5z" />
        <path d="M9.5 9.5h5l-3 3.25 3 3.25h-5" strokeLinecap="round" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight">Existing Application</span>
    </Link>
  );
}

function ConsumerHeader({ search }: { search?: HeaderSearch }) {
  const pathname = usePathname();
  const router = useRouter();
  const onHome = pathname === "/";
  const onMap = pathname?.startsWith("/browse");
  const onWatched = pathname?.startsWith("/favourites");
  const [localQuery, setLocalQuery] = useState("");

  const query = search ? search.value : localQuery;
  const setQuery = search ? search.onChange : setLocalQuery;

  return (
    <header className="sticky top-0 z-[1100] bg-[#28A3B3] text-white">
      <div className="flex h-[46px] items-center gap-3 px-4">
        <ExistingApplicationLogo />
        <span className="inline-flex h-[26px] cursor-default select-none items-center gap-0.5 rounded-[3px] border border-white/80 px-1.5 text-[12px] font-semibold">
          ON
          <ChevronDown className="h-3 w-3" strokeWidth={3} />
        </span>

        {!onHome ? (
          <label className="flex h-[30px] w-full max-w-[300px] items-center gap-2 rounded-[4px] bg-white px-2.5 text-[#333]">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#28A3B3]" strokeWidth={2.5} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !search) {
                  const q = query.trim();
                  router.push(`/browse?status=active${q ? `&q=${encodeURIComponent(q)}` : ""}`);
                }
              }}
              placeholder="Type address, Listing # or Ask SigmaAI anything"
              className="w-full bg-transparent text-[12px] outline-none placeholder:text-[#9aa5a8]"
            />
          </label>
        ) : null}

        <nav className="ml-auto flex items-center gap-4 text-[13px] font-medium">
          <HomeNavItem active={onHome} showHint={!!onMap} />
          <MapSearchNavItem active={!!onMap} showHint={onHome} />
          <InertNavItem label="Market Trends" />
          <InertNavItem label="Sell" caret />
          <InertNavItem label="Agents" />
          <InertNavItem label="Tools" caret />
          <span className="h-4 w-px bg-white/70" aria-hidden />
          <Link
            href="/favourites"
            className={`flex items-center gap-0.5 border-b-2 py-1 ${
              onWatched ? "border-white" : "border-transparent hover:border-white/60"
            }`}
          >
            Watched
            <ChevronDown className="h-3 w-3" strokeWidth={3} />
          </Link>
          <UserMenu />
        </nav>
      </div>
    </header>
  );
}

const HOME_HINT_KEY = "sigmaiq.hint.homePage";
const MAP_HINT_KEY = "sigmaiq.hint.mapSearch";

/** A nav link with a dismissible tip below it. The tip stays dismissed once closed or once the link is used. */
function NavItemWithHint({
  href,
  label,
  active,
  hint,
  storageKey,
  showHint,
}: {
  href: string;
  label: string;
  active: boolean;
  hint: string;
  storageKey: string;
  /** Whether this is a page where the tip is relevant. */
  showHint: boolean;
}) {
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(storageKey) === "dismissed");
    } catch {
      setDismissed(false);
    }
  }, [storageKey]);

  function dismissHint() {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, "dismissed");
    } catch {
      // The hint simply shows again next visit.
    }
  }

  return (
    <div className="relative">
      <Link
        href={href}
        onClick={() => {
          if (showHint && !dismissed) dismissHint();
        }}
        className={`border-b-2 py-1 ${active ? "border-white" : "border-transparent hover:border-white/60"}`}
      >
        {label}
      </Link>
      {showHint && !dismissed ? (
        <div
          role="dialog"
          aria-label={`Tip: ${hint}`}
          className="absolute left-1/2 top-full z-10 mt-3 flex w-max -translate-x-1/2 items-center gap-2 rounded-md bg-slate-900 py-2 pr-2 pl-3 text-[13px] font-medium text-white shadow-lg"
        >
          <span aria-hidden className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 bg-slate-900" />
          <span>{hint}</span>
          <button
            type="button"
            aria-label="Dismiss tip"
            onClick={dismissHint}
            className="grid size-5 place-items-center rounded text-slate-300 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** The home tip only appears once they are on the map search page. */
function HomeNavItem({ active, showHint }: { active: boolean; showHint: boolean }) {
  return <NavItemWithHint href="/" label="Home" active={active} hint="Visit home page here!" storageKey={HOME_HINT_KEY} showHint={showHint} />;
}

/** The map search tip appears on the home page. */
function MapSearchNavItem({ active, showHint }: { active: boolean; showHint: boolean }) {
  return (
    <NavItemWithHint
      href="/browse?status=active"
      label="Map Search"
      active={active}
      hint="Click here to search by map"
      storageKey={MAP_HINT_KEY}
      showHint={showHint}
    />
  );
}

function InertNavItem({ label, caret = false }: { label: string; caret?: boolean }) {
  return (
    <span className="flex cursor-default select-none items-center gap-0.5 py-1">
      {label}
      {caret ? <ChevronDown className="h-3 w-3" strokeWidth={3} /> : null}
    </span>
  );
}

const USER_HINT_KEY = "sigmaiq.hint.changeUser";

function UserMenu() {
  const { userId } = useSessionUser();
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [hintVisible, setHintVisible] = useState(false);

  useEffect(() => {
    try {
      setHintVisible(localStorage.getItem(USER_HINT_KEY) !== "dismissed");
    } catch {
      setHintVisible(true);
    }
  }, []);

  function dismissHint() {
    setHintVisible(false);
    try {
      localStorage.setItem(USER_HINT_KEY, "dismissed");
    } catch {
      // The hint simply shows again next visit.
    }
  }

  useEffect(() => {
    fetch(withBase("/api/users"), { credentials: "include" })
      .then((r) => r.json())
      .then((d) => setUsers(d.users || []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const current = users.find((u) => u.id === userId);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Switch user"
        onClick={() => {
          setOpen((v) => !v);
          if (hintVisible) dismissHint();
        }}
        className="py-1 font-medium hover:opacity-90"
      >
        {current?.name || "Ankit"}
      </button>
      {hintVisible && !open ? (
        <div
          role="dialog"
          aria-label="Tip: change user"
          className="absolute right-0 top-full z-10 mt-3 flex w-max items-center gap-2 rounded-md bg-slate-900 py-2 pr-2 pl-3 text-[13px] font-medium text-white shadow-lg"
        >
          <span aria-hidden className="absolute -top-1.5 right-4 size-3 rotate-45 bg-slate-900" />
          <span>Change user here</span>
          <button
            type="button"
            aria-label="Dismiss tip"
            onClick={dismissHint}
            className="grid size-5 place-items-center rounded text-slate-300 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      ) : null}
      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-44 overflow-hidden rounded-md border border-[#e3eaec] bg-white py-1 text-[13px] text-[#333] shadow-lg"
        >
          {users.map((u) => (
            <button
              key={u.id}
              role="menuitem"
              type="button"
              onClick={async () => {
                setOpen(false);
                if (u.id === userId) return;
                await setStoredUserId(u.id);
                router.refresh();
              }}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[#eef8f9] ${
                u.id === userId ? "font-semibold text-[#28A3B3]" : ""
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: u.avatar_color }}
                aria-hidden
              />
              {u.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ConsumerFooter() {
  return (
    <footer className="flex h-[24px] shrink-0 items-center bg-[#28A3B3] px-4 text-[10px] font-medium text-white">
      <span>Existing Application Inc. Brokerage</span>
      <div className="mx-auto flex cursor-default select-none items-center gap-5">
        {["About", "Sold", "Careers", "FAQs", "Feedback", "Privacy", "Terms", "LLMs.txt"].map(
          (label) => (
            <span key={label}>{label}</span>
          ),
        )}
      </div>
      <span>v7.22.84</span>
    </footer>
  );
}
