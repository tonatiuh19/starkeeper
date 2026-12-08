import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

const navItems = [
  { href: "/#services", label: "Platform" },
  { href: "/#why", label: "Why StarKeeper" },
  { href: "/#audience", label: "Who it's for" },
  { href: "/#trust", label: "Trust" },
];

const DEMO_HREF = "/#demo";

export function StarMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("h-8 w-8", className)}
    >
      <rect width="32" height="32" className="fill-primary" />
      <path
        d="M16 7.5l2.47 5.2 5.63.72-4.14 3.9 1.07 5.6L16 20.4l-5.03 2.52 1.07-5.6-4.14-3.9 5.63-.72L16 7.5z"
        className="fill-star"
      />
    </svg>
  );
}

export default function AppLayout() {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMenuOpen(false);
    if (!location.hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, [location.pathname, location.hash]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 text-foreground backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <StarMark />
            <span className="whitespace-nowrap text-lg font-bold tracking-tight">StarKeeper</span>
          </Link>

          <nav aria-label="Primary" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {navItems.map((item) => (
                <li key={item.href}>
                  <Link
                    to={item.href}
                    className="whitespace-nowrap rounded-none px-3 py-2 text-sm font-medium text-muted-foreground transition-colors duration-200 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className={cn(buttonVariants({ variant: "outline", size: "default" }), "hidden whitespace-nowrap sm:inline-flex")}
            >
              {t("nav.staffSignIn")}
            </Link>
            <Link
              to={DEMO_HREF}
              className={cn(buttonVariants({ size: "default" }), "hidden whitespace-nowrap sm:inline-flex")}
            >
              Request a demo
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              className="inline-flex h-10 w-10 items-center justify-center rounded-none text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
              <span className="sr-only">{menuOpen ? "Close menu" : "Open menu"}</span>
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            id="mobile-nav"
            aria-label="Primary mobile"
            className="animate-fade-up border-t border-border px-4 pb-4 pt-2 lg:hidden"
          >
            <ul className="grid gap-1">
              {navItems.map((item) => (
                <li key={item.href}>
                  <Link
                    to={item.href}
                    className="flex min-h-12 items-center rounded-none px-3 text-base font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              <li className="pt-2">
                <Link to="/login" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 w-full")}>
                  {t("nav.staffSignIn")}
                </Link>
              </li>
              <li className="pt-2">
                <Link
                  to={DEMO_HREF}
                  className={cn(buttonVariants({ size: "lg" }), "h-12 w-full")}
                >
                  Request a demo
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </li>
            </ul>
          </nav>
        )}
      </header>

      <main className="flex-1" key={location.pathname}>
        <Outlet />
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 text-sm text-muted-foreground sm:px-6 lg:px-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-2.5">
              <StarMark />
              <span className="font-bold text-foreground">StarKeeper</span>
            </div>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
              {navItems.map((item) => (
                <Link key={item.href} to={item.href} className="hover:text-foreground">
                  {item.label}
                </Link>
              ))}
              <Link to={DEMO_HREF} className="font-semibold text-primary hover:underline">
                Request a demo
              </Link>
            </nav>
          </div>
          <div className="flex flex-col gap-2 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
            {import.meta.env.VITE_PUBLIC_SERVICE_MODE === "safety" ? (
              <>
                <p>StarKeeper: software for vehicle inspection stations.</p>
                <p>Official certificates are only issued through authorized workflows.</p>
              </>
            ) : (
              <>
                <p>StarKeeper: software for California Smog Check stations.</p>
                <p>Official BAR results are only finalized through authorized workflows.</p>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
