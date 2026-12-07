import {
  LayoutDashboard,
  CarFront,
  Users,
  ClipboardCheck,
  History,
  ShieldCheck,
  Receipt,
  Bell,
  FileText,
  FileBarChart,
  CalendarClock,
  Building2,
  UserCog,
  ScrollText,
  Settings,
} from "lucide-react";
import PortalShell, { type PortalNavItem } from "@/components/portal/PortalShell";

const ALL = ["owner", "manager", "counter", "technician", "viewer"];
const FLOOR = ["owner", "manager", "technician", "counter"];
const BAY = ["owner", "manager", "technician", "counter", "viewer"];
const MONEY = ["owner", "manager", "technician", "counter", "viewer"];
const INSIGHT = ["owner", "manager", "viewer"];
const SETUP = ["owner", "manager"];

const nav: PortalNavItem[] = [
  { to: "/admin", end: true, labelKey: "pages.dashboard", icon: LayoutDashboard, roles: ALL },
  { to: "/admin/check-in", labelKey: "pages.checkIn", icon: CarFront, section: "sections.floor", roles: FLOOR },
  { to: "/admin/vehicles", labelKey: "pages.vehicles", icon: CarFront, section: "sections.floor", roles: ALL },
  { to: "/admin/customers", labelKey: "pages.customers", icon: Users, section: "sections.floor", roles: ["owner", "manager", "technician", "counter", "viewer"] },
  { to: "/admin/inspections", labelKey: "pages.inspections", icon: ClipboardCheck, section: "sections.bay", roles: BAY },
  { to: "/admin/history", labelKey: "pages.history", icon: History, section: "sections.bay", roles: BAY },
  { to: "/admin/compliance", labelKey: "pages.compliance", icon: ShieldCheck, section: "sections.bay", roles: BAY },
  { to: "/admin/receipts", labelKey: "pages.receipts", icon: Receipt, section: "sections.followUp", roles: MONEY },
  { to: "/admin/reminders", labelKey: "pages.reminders", icon: Bell, section: "sections.followUp", roles: MONEY },
  { to: "/admin/renewals", labelKey: "pages.renewals", icon: FileText, section: "sections.followUp", roles: MONEY },
  { to: "/admin/reports", labelKey: "pages.reports", icon: FileBarChart, section: "sections.insight", roles: INSIGHT },
  { to: "/admin/day", labelKey: "pages.day", icon: CalendarClock, section: "sections.insight", roles: INSIGHT },
  { to: "/admin/locations", labelKey: "pages.locations", icon: Building2, section: "sections.setup", roles: SETUP },
  { to: "/admin/staff", labelKey: "pages.staff", icon: UserCog, section: "sections.setup", roles: SETUP },
  { to: "/admin/audit", labelKey: "pages.audit", icon: ScrollText, section: "sections.setup", roles: SETUP },
  { to: "/admin/settings", labelKey: "pages.settings", icon: Settings, section: "sections.setup", roles: ALL },
];

export default function AdminLayout() {
  return (
    <PortalShell
      nav={nav}
      tabs={["/admin", "/admin/check-in", "/admin/inspections", "/admin/customers"]}
      loginPath="/login"
    />
  );
}
