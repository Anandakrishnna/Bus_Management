import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ErrorBoundary } from './components/ErrorBoundary'
import { installGlobalErrorHandlers } from './lib/errorLogger'
import {
  AdminOnlyRoute,
  AnyOwnerRoute,
  BusAccessRoute,
  OwnerOnlyRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from './components/ProtectedRoute'
import { AppShell } from './components/AppShell'
import { LoginPage } from './pages/LoginPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { BusGridPage } from './pages/BusGridPage'
import { BusDashboardPage } from './pages/BusDashboardPage'
import { BusSettingsPage } from './pages/BusSettingsPage'
import { SheetsListPage } from './pages/SheetsListPage'
import { SheetFormPage } from './pages/SheetFormPage'
import { TaxPage } from './pages/TaxPage'
import { InsurancePage } from './pages/InsurancePage'
import { TyresPage } from './pages/TyresPage'
import { MechanicalPage } from './pages/MechanicalPage'
import { NonMechanicalPage } from './pages/NonMechanicalPage'
import { BreakPage } from './pages/BreakPage'
import { ReportsPage } from './pages/ReportsPage'
import { AdminAnalyticsPage } from './pages/AdminAnalyticsPage'

function AppRoutes() {
  return (
    <Routes>
      {/* Public-only auth entry */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      {/* Password recovery callback */}
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* Authenticated routes */}
      <Route element={<ProtectedRoute />}>
        <Route
          path="/"
          element={
            <AppShell>
              <BusGridPage />
            </AppShell>
          }
        />

        {/* Fleet-wide Owner Reports */}
        <Route element={<AnyOwnerRoute />}>
          <Route
            path="/reports"
            element={
              <AppShell>
                <ReportsPage />
              </AppShell>
            }
          />
        </Route>

        {/* Bus-scoped routes (Owner or Manager) */}
        <Route path="/buses/:busId" element={<BusAccessRoute />}>
          {/* Collection Sheets: Owners + Managers (RLS restricts managers to current month) */}
          <Route
            path="sheets"
            element={
              <AppShell>
                <SheetsListPage />
              </AppShell>
            }
          />
          <Route
            path="sheets/new"
            element={
              <AppShell>
                <SheetFormPage />
              </AppShell>
            }
          />
          <Route
            path="sheets/:sheetId"
            element={
              <AppShell>
                <SheetFormPage />
              </AppShell>
            }
          />

          {/* Owner-only modules */}
          <Route element={<OwnerOnlyRoute />}>
            <Route
              index
              element={
                <AppShell>
                  <BusDashboardPage />
                </AppShell>
              }
            />
            <Route
              path="settings"
              element={
                <AppShell>
                  <BusSettingsPage />
                </AppShell>
              }
            />
            <Route
              path="tax"
              element={
                <AppShell>
                  <TaxPage />
                </AppShell>
              }
            />
            <Route
              path="insurance"
              element={
                <AppShell>
                  <InsurancePage />
                </AppShell>
              }
            />
            <Route
              path="tyres"
              element={
                <AppShell>
                  <TyresPage />
                </AppShell>
              }
            />
            <Route
              path="mechanical"
              element={
                <AppShell>
                  <MechanicalPage />
                </AppShell>
              }
            />
            <Route
              path="non-mechanical"
              element={
                <AppShell>
                  <NonMechanicalPage />
                </AppShell>
              }
            />
            <Route
              path="reports"
              element={
                <AppShell>
                  <ReportsPage />
                </AppShell>
              }
            />
            <Route
              path="break"
              element={
                <AppShell>
                  <BreakPage />
                </AppShell>
              }
            />
          </Route>
        </Route>

        {/* Platform operator analytics (whitelisted app_admins only) */}
        <Route element={<AdminOnlyRoute />}>
          <Route
            path="/admin"
            element={
              <AppShell>
                <AdminAnalyticsPage />
              </AppShell>
            }
          />
        </Route>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  useEffect(() => {
    installGlobalErrorHandlers()
  }, [])

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
