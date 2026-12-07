import "./global.css";
import "./i18n";

import { Toaster } from "@/components/ui/toaster";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import { store } from "@/store";
import AppLayout from "@/components/layout/AppLayout";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Login from "./pages/auth/Login";
import AdminLayout from "./pages/admin/AdminLayout";
import AdminDashboard from "./pages/admin/Dashboard";
import CheckIn from "./pages/admin/CheckIn";
import Estimator from "./pages/admin/Estimator";
import Reports from "./pages/admin/Reports";
import DayBoard from "./pages/admin/DayBoard";
import Settings from "./pages/admin/Settings";
import {
  AuditPage,
  CustomersPage,
  HistoryPage,
  InspectionsPage,
  LocationsPage,
  ReceiptsPage,
  RemindersPage,
  RenewalsPage,
  StaffPage,
  VehiclesPage,
} from "./pages/admin/lists";

const App = () => (
  <Provider store={store}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="check-in" element={<CheckIn />} />
            <Route path="vehicles" element={<VehiclesPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="inspections" element={<InspectionsPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="compliance" element={<Estimator />} />
            <Route path="receipts" element={<ReceiptsPage />} />
            <Route path="reminders" element={<RemindersPage />} />
            <Route path="renewals" element={<RenewalsPage />} />
            <Route path="reports" element={<Reports />} />
            <Route path="day" element={<DayBoard />} />
            <Route path="locations" element={<LocationsPage />} />
            <Route path="staff" element={<StaffPage />} />
            <Route path="audit" element={<AuditPage />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Index />} />
            <Route path="/dashboard" element={<Navigate to="/admin" replace />} />
            <Route path="/intake" element={<Navigate to="/admin/check-in" replace />} />
            <Route path="/customers" element={<Navigate to="/admin/customers" replace />} />
            <Route path="/inspections" element={<Navigate to="/admin/inspections" replace />} />
            <Route path="/receipts" element={<Navigate to="/admin/receipts" replace />} />
            <Route path="/reminders" element={<Navigate to="/admin/reminders" replace />} />
            <Route path="/reports" element={<Navigate to="/admin/reports" replace />} />
            <Route path="/settings" element={<Navigate to="/admin/settings" replace />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </Provider>
);

createRoot(document.getElementById("root")!).render(<App />);
