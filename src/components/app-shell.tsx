import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  CandlestickChart,
  Compass,
  FlaskConical,
  Layers3,
  LineChart,
  Menu,
  Newspaper,
  Scale,
  Settings,
  Star,
  SunMedium,
  Moon,
  X,
} from "lucide-react";
import { SearchBox } from "@/components/search-box";
import { useDesk } from "@/lib/desk-store";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Home", icon: Compass },
  { to: "/markets", label: "Markets", icon: Activity },
  { to: "/stocks", label: "All stocks", icon: Layers3 },
  { to: "/screener", label: "Screener", icon: LineChart },
  { to: "/strategy", label: "Strategies", icon: CandlestickChart },
  { to: "/trade-planner", label: "Trade planner", icon: Scale },
  { to: "/paper-trading", label: "Paper trading", icon: FlaskConical },
  { to: "/backtesting", label: "Backtest", icon: LineChart },
  { to: "/watchlist", label: "Watchlist", icon: Star },
  { to: "/alerts", label: "Alerts", icon: Bell },
  { to: "/news", label: "News", icon: Newspaper },
  { to: "/compare", label: "Compare", icon: Scale },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const prefs = useDesk((s) => s.prefs);
  const setPrefs = useDesk((s) => s.setPrefs);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const pending = useDesk.persist.rehydrate();
    void Promise.resolve(pending).then(() => {
      useDesk.getState().setHydrated(true);
      const saved = useDesk.getState().prefs.theme;
      const early = document.documentElement.dataset.theme === "light" ? "light" : "dark";
      const theme = saved || early;
      document.documentElement.dataset.theme = theme;
      if (theme !== saved) useDesk.getState().setPrefs({ theme });
    });
  }, []);

  function toggleTheme() {
    const next = prefs.theme === "light" ? "dark" : "light";
    setPrefs({ theme: next });
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("mrutrade-theme", next);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-border bg-bg/90 backdrop-blur">
        <div className="flex items-center gap-3 px-3 py-2 lg:px-4">
          <button className="grid size-11 place-items-center rounded-md border border-border lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <Mark />
            <span className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight">mRuTrade</span>
              <span className="hidden text-[11px] text-muted sm:block">Analyze. Test. Trade smarter.</span>
            </span>
          </Link>
          <div className="min-w-0 flex-1">
            <SearchBox />
          </div>
          <button onClick={toggleTheme} className="grid size-11 shrink-0 place-items-center rounded-md border border-border" aria-label="Toggle color theme">
            {prefs.theme === "light" ? <Moon className="size-4" /> : <SunMedium className="size-4" />}
          </button>
        </div>
        <p className="border-t border-border px-3 py-1.5 text-[11px] leading-relaxed text-muted lg:px-4">
          Delayed prototype data. Not an NSE/BSE licensed feed. Setups are conditional scenarios, not guaranteed outcomes, and not investment advice.
        </p>
      </header>
      <div className="lg:grid lg:grid-cols-[220px_1fr]">
        <aside className="sticky top-[92px] hidden h-[calc(100vh-92px)] flex-col gap-0.5 overflow-y-auto border-r border-border p-2 lg:flex">
          {NAV.map((item) => (
            <NavLink key={item.to} {...item} active={path === item.to || (item.to !== "/" && path.startsWith(item.to))} />
          ))}
        </aside>
        <main className="min-w-0 px-3 py-4 pb-24 lg:px-6 lg:pb-10">{children}</main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface lg:hidden">
        {[
          NAV[0],
          NAV[1],
          NAV[2],
          NAV[6],
        ].map((item) => (
          <Link key={item.to} to={item.to} className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[10px]", path === item.to ? "text-brass" : "text-muted")}>
            <item.icon className="size-4" />
            {item.label.split(" ")[0]}
          </Link>
        ))}
        <button className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[10px] text-muted" onClick={() => setOpen(true)}>
          <Menu className="size-4" />
          More
        </button>
      </nav>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-bg/70" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="rise absolute inset-y-0 left-0 flex w-[min(100%,280px)] flex-col border-r border-border bg-surface p-3">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold">mRuTrade</span>
              <button className="grid size-11 place-items-center" onClick={() => setOpen(false)} aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex flex-col gap-0.5 overflow-y-auto">
              {NAV.map((item) => (
                <Link key={item.to} to={item.to} onClick={() => setOpen(false)} className={cn("flex min-h-11 items-center gap-2 rounded-md px-2 text-sm", path === item.to ? "bg-surface-2 text-brass" : "text-fg")}>
                  <item.icon className="size-4" />
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NavLink({ to, label, icon: Icon, active }: { to: string; label: string; icon: typeof Compass; active: boolean }) {
  return (
    <Link to={to} className={cn("flex min-h-10 items-center gap-2 rounded-md px-2 text-sm", active ? "bg-surface-2 text-brass" : "text-fg hover:bg-surface-2")}>
      <Icon className="size-4 shrink-0" />
      {label}
    </Link>
  );
}

function Mark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="6" fill="var(--mr-surface-2)" stroke="var(--mr-border)" />
      <path d="M6 19 V12" stroke="var(--mr-muted)" strokeWidth="2" />
      <path d="M12 19 V9" stroke="var(--mr-brass)" strokeWidth="2" />
      <path d="M18 19 V7" stroke="var(--mr-up)" strokeWidth="2" />
      <path d="M22 19 V11" stroke="var(--mr-fg)" strokeWidth="2" />
    </svg>
  );
}
