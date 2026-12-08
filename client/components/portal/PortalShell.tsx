import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LogOut, Menu, MoreHorizontal, Users, X, type LucideIcon } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchMe, logout, switchTenant } from "@/store/slices/authSlice";
import { fetchSettings } from "@/store/slices/stationSlice";
import { applyServiceMode } from "@/i18n";
import { api, consoleLock, pinStorage } from "@/lib/api";
import { canSwitchShop, counterLive, effectiveRole, holdsShop, pathAllowed } from "@/lib/tabletRole";
import TabletLock, { requestTabletLock } from "@/components/station/TabletLock";
import { ConsoleSkeleton } from "@/components/ui/skeleton";
import i18n from "@/i18n";

export type PortalNavItem = {
  to: string;
  end?: boolean;
  labelKey: string;
  icon: LucideIcon;
  section?: string;
  roles?: string[];
};

type Props = {
  nav: PortalNavItem[];
  tabs: string[];
  loginPath: string;
};

export default function PortalShell({ nav, tabs, loginPath }: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const navId = useId();
  const [navOpen, setNavOpen] = useState(false);
  const token = useAppSelector((s) => s.auth.token);
  const user = useAppSelector((s) => s.auth.user);
  const loading = useAppSelector((s) => s.auth.loading);

  const pin = useSyncExternalStore(pinStorage.subscribe, pinStorage.snapshot, pinStorage.snapshot);
  const locked = useSyncExternalStore(consoleLock.subscribe, consoleLock.snapshot, consoleLock.snapshot);
  const settings = useAppSelector((state) => state.station.settings);
  const pinRole = pin?.role || null;
  const live = counterLive(user, pinRole);
  const pinSeen = useRef<string | null>(null);
  const [handoffNote, setHandoffNote] = useState("");

  useEffect(() => {
    if (user && !locked) void dispatch(fetchSettings());
  }, [dispatch, locked, user]);

  const mode = settings?.tenant?.service_mode === "safety" ? "safety" : "smog";
  useEffect(() => {
    applyServiceMode(user ? mode : "smog");
  }, [mode, user]);

  useEffect(() => {
    if (!locked || !token) return;
    void api.post("/api/auth/console/lock").catch(() => undefined);
  }, [locked, token]);

  useEffect(() => {
    if (!user) return;
    if (!pathAllowed(location.pathname, user, pinRole)) {
      navigate("/admin", { replace: true });
      return;
    }
    if (!pinRole && user.platformRole === "platform_owner") return;
    const role = effectiveRole(user, pinRole);
    const blocked = nav.some((item) => {
      const here = item.end ? location.pathname === item.to : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
      return here && !!item.roles?.length && !!role && !item.roles.includes(role);
    });
    if (blocked) navigate("/admin", { replace: true });
  }, [location.pathname, nav, navigate, pinRole, user]);

  useEffect(() => {
    const pinId = pin?.userId || "";
    if (!pinId) {
      pinSeen.current = "";
      return;
    }
    if (pinSeen.current === null) {
      pinSeen.current = pinId;
      return;
    }
    if (pinSeen.current === pinId) return;
    pinSeen.current = pinId;
    navigate("/admin", { replace: true });
  }, [navigate, pin?.userId]);

  useEffect(() => {
    if (!token) {
      navigate(loginPath, { replace: true, state: { from: location.pathname } });
      return;
    }
    if (!user) void dispatch(fetchMe());
  }, [token, user, dispatch, navigate, loginPath, location.pathname]);

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [navOpen]);

  const beginHandoff = async () => {
    if (holdsShop(user) && !pinRole) {
      const result = await dispatch(fetchSettings());
      const ready = fetchSettings.fulfilled.match(result) && Boolean(result.payload?.selfPinSet);
      if (!ready) {
        setHandoffNote(t("pin.needOwner"));
        return;
      }
    }
    setHandoffNote("");
    requestTabletLock();
  };

  if (!user) {
    if (locked) {
      return (
        <div className="portal-shell is-locked">
          <TabletLock shopName="StarKeeper" timeZone="America/Los_Angeles" minutes={5} canLock />
        </div>
      );
    }
    return <ConsoleSkeleton label={t("portal.loading")} />;
  }

  const visible = nav.filter((item) => {
    if (!pathAllowed(item.to, user, pinRole)) return false;
    if (!pinRole && user.platformRole === "platform_owner") return true;
    if (!item.roles?.length) return true;
    const role = effectiveRole(user, pinRole);
    return !!role && item.roles.includes(role);
  });

  const tabItems = tabs
    .map((path) => visible.find((item) => item.to === path))
    .filter((item): item is PortalNavItem => !!item)
    .slice(0, 4);

  const closeNav = () => setNavOpen(false);

  const link = (item: PortalNavItem) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      onClick={closeNav}
      className={({ isActive }) => (isActive ? "portal-nav-link is-active" : "portal-nav-link")}
    >
      <item.icon size={18} aria-hidden />
      <span>{t(item.labelKey)}</span>
    </NavLink>
  );

  return (
    <div className={`portal-shell${navOpen ? " is-nav-open" : ""}${live ? " is-live" : ""}${locked ? " is-locked" : ""}`}>
      {locked ? null : <>
      <header className="portal-live-bar">
        <button type="button" className="portal-live-menu" onClick={() => setNavOpen(true)}>
          <Menu size={20} aria-hidden /> {t("live.menu")}
        </button>
        <strong className="min-w-0 truncate">
          {user.tenantName || "StarKeeper"}
          {pin?.name ? <span className="portal-live-who"> · {pin.name}</span> : null}
        </strong>
        <button type="button" className="portal-live-switch" onClick={() => void beginHandoff()}>
          <Users size={20} aria-hidden /> {t("pin.switch")}
        </button>
      </header>
      <header className="portal-mobile-bar">
        <Link to="/admin" className="portal-mobile-brand" onClick={closeNav}>
          <strong>StarKeeper</strong>
          <span className="portal-mobile-kicker">{t("portal.console")}</span>
        </Link>
        <LanguageToggle />
      </header>

      <button
        type="button"
        className="portal-nav-overlay"
        aria-label={t("portal.close")}
        tabIndex={navOpen ? 0 : -1}
        onClick={closeNav}
      />

      <aside className="portal-sidebar" id={navId} aria-label={t("portal.menu")}>
        <div className="portal-sheet-head">
          <span className="portal-sheet-grip" aria-hidden />
          <strong>{t("portal.menu")}</strong>
          <button type="button" className="portal-sheet-close" onClick={closeNav} aria-label={t("portal.close")}>
            <X size={18} aria-hidden />
          </button>
        </div>
        <Link to="/" className="portal-sidebar-brand" onClick={closeNav}>
          StarKeeper
        </Link>
        <p className="portal-sidebar-kicker">{user.tenantName || t("portal.console")}</p>
        {user.memberships.length > 1 && canSwitchShop(user, pinRole) ? (
          <label className="portal-tenant-switch">
            <span className="sr-only">{t("pages.locations")}</span>
            <select
              value={user.tenantId ?? ""}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (next) void dispatch(switchTenant(next));
              }}
            >
              {user.memberships.map((item) => (
                <option key={item.tenantId} value={item.tenantId}>
                  {item.tenantName}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <nav className={`portal-sidebar-nav${visible.some((item) => item.section) ? " has-sections" : ""}`}>
          {visible.map((item, index) => {
            const heading =
              item.section && item.section !== visible[index - 1]?.section ? (
                <p key={`s-${item.section}`} className="portal-nav-section">
                  <span>{t(item.section)}</span>
                </p>
              ) : null;
            const row = link(item);
            return heading ? [heading, row] : row;
          })}
        </nav>
        <div className="portal-sidebar-foot">
          <div className="portal-account-copy">
            <strong>{pin?.name || `${user.firstName} ${user.lastName}`}</strong>
            <span className="portal-account-email">{pin ? user.tenantName : user.email}</span>
            <span className="portal-account-role">
              {pin && holdsShop(user)
                ? t(`roles.${effectiveRole(user, pinRole)}`)
                : user.platformRole
                  ? t(`roles.${user.platformRole}`)
                  : effectiveRole(user, pinRole)
                    ? t(`roles.${effectiveRole(user, pinRole)}`)
                    : ""}
              {!pin && user.role && user.platformRole ? ` · ${t(`roles.${user.role}`)}` : ""}
            </span>
          </div>
          <LanguageToggle />
          <button type="button" className="portal-action portal-action--live" onClick={() => void beginHandoff()}>
            <Users size={22} aria-hidden />
            <span>
              <strong>{t("pin.switch")}</strong>
              <small>{t("pin.switchHint")}</small>
            </span>
          </button>
          {handoffNote ? <p className="portal-handoff-note">{handoffNote}</p> : null}
          <button
            type="button"
            className="portal-action portal-action--quiet"
            onClick={() => {
              closeNav();
              dispatch(logout());
              navigate(loginPath);
            }}
          >
            <LogOut size={20} aria-hidden />
            <span>
              <strong>{t("portal.logout")}</strong>
            </span>
          </button>
        </div>
      </aside>

      <main className="portal-main">
        <Outlet />
      </main>

      <nav className="portal-tabbar" aria-label={t("portal.quickNav")}>
        {tabItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => (isActive && !navOpen ? "portal-tab is-active" : "portal-tab")}
          >
            <span className="portal-tab-icon">
              <item.icon size={21} strokeWidth={1.8} aria-hidden />
            </span>
            <span className="portal-tab-label">{t(item.labelKey)}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className={navOpen ? "portal-tab is-active" : "portal-tab"}
          aria-expanded={navOpen}
          aria-controls={navId}
          onClick={() => setNavOpen((open) => !open)}
        >
          <span className="portal-tab-icon">
            <MoreHorizontal size={21} strokeWidth={1.8} aria-hidden />
          </span>
          <span className="portal-tab-label">{t("portal.more")}</span>
        </button>
      </nav>
      </>}
      <TabletLock
        shopName={user.tenantName || "StarKeeper"}
        timeZone={String(settings?.tenant?.timezone || "America/Los_Angeles")}
        minutes={Number(settings?.tenant?.idle_lock_minutes || 5)}
        canLock={Boolean(settings?.selfPinSet)}
      />
    </div>
  );
}

export function LanguageToggle({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const { t, i18n: current } = useTranslation();
  return (
    <div className={tone === "light" ? "portal-lang portal-lang--light" : "portal-lang"} role="group" aria-label={t("lang.label")}>
      {(["en", "es"] as const).map((code) => (
        <button
          key={code}
          type="button"
          className={current.language?.startsWith(code) ? "is-active" : ""}
          onClick={() => void i18n.changeLanguage(code)}
        >
          {t(`lang.${code}`)}
        </button>
      ))}
    </div>
  );
}

export function PageFrame({ title, lead, action }: { title: string; lead?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold text-foreground sm:text-3xl">{title}</h1>
        {lead ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{lead}</p> : null}
      </div>
      {action}
    </div>
  );
}
