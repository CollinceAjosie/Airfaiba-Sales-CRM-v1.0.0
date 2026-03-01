import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";
import LoginPage from "./pages/LoginPage";
import SetupPage from "./pages/SetupPage";
import DashboardPage from "./pages/DashboardPage";
import LeadsPage from "./pages/LeadsPage";
import LeadDetailPage from "./pages/LeadDetailPage";
import UsersPage from "./pages/UsersPage";
import StagesPage from "./pages/StagesPage";
import PackagesPage from "./pages/PackagesPage";
import SettingsPage from "./pages/SettingsPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import ChangePasswordPage from "./pages/ChangePasswordPage";
import LogsPage from "./pages/LogsPage";
import SignupPage from "./pages/SignupPage";
import AboutPage from "./pages/AboutPage";
import BackupPage from "./pages/BackupPage";

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading-screen"><div className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  // Force password change for: admin-created users (not self-signup), or expired passwords
  const forceChange = (user.must_change_password && !user.self_signup) || user.password_expired;
  if (forceChange && window.location.pathname !== "/change-password")
    return <Navigate to="/change-password" replace />;
  if (adminOnly && !["admin","superadmin"].includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
}

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading-screen"><div className="spinner" /></div>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />} />
      <Route path="/setup" element={<SetupPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/change-password" element={
        <ProtectedRoute>
          <ChangePasswordPage />
        </ProtectedRoute>
      } />
      <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="leads" element={<LeadsPage />} />
        <Route path="leads/:id" element={<LeadDetailPage />} />
        <Route path="users" element={<ProtectedRoute adminOnly><UsersPage /></ProtectedRoute>} />
        <Route path="stages" element={<ProtectedRoute adminOnly><StagesPage /></ProtectedRoute>} />
        <Route path="packages" element={<ProtectedRoute adminOnly><PackagesPage /></ProtectedRoute>} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="logs" element={<ProtectedRoute adminOnly><LogsPage /></ProtectedRoute>} />
        <Route path="about"  element={<AboutPage />} />
        <Route path="backup" element={<ProtectedRoute adminOnly><BackupPage /></ProtectedRoute>} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
