import React from 'react';
import { AuthProvider, RouterProvider, useRouter } from './lib/router';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AuditHistoryPage } from './pages/AuditHistoryPage';
import { DestinationDetailPage } from './pages/DestinationDetailPage';
import { DirectionsPage } from './pages/DirectionsPage';
import { HomePage } from './pages/HomePage';
import { LocationEditorPage } from './pages/LocationEditorPage';
import { ReportIssuePage } from './pages/ReportIssuePage';
import { SearchResultsPage } from './pages/SearchResultsPage';

function AppRoutes() {
  const { pathname } = useRouter();
  const cleanPath = pathname !== '/' && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  if (cleanPath === '/' || cleanPath === '') {
    return <HomePage />;
  }
  if (cleanPath === '/directory') {
    return <SearchResultsPage />;
  }
  if (cleanPath.startsWith('/destination/')) {
    const slugOrId = decodeURIComponent(cleanPath.slice('/destination/'.length));
    return <DestinationDetailPage slugOrId={slugOrId} />;
  }
  if (cleanPath === '/directions') {
    return <DirectionsPage />;
  }
  if (cleanPath.startsWith('/directions/')) {
    const slugOrId = decodeURIComponent(cleanPath.slice('/directions/'.length));
    return <DirectionsPage slugOrId={slugOrId} />;
  }
  if (cleanPath === '/report-issue') {
    return <ReportIssuePage />;
  }
  if (cleanPath === '/admin/login') {
    return <AdminLoginPage />;
  }
  if (cleanPath === '/admin') {
    return <AdminDashboardPage />;
  }
  if (cleanPath === '/admin/locations/new') {
    return <LocationEditorPage />;
  }
  if (cleanPath.startsWith('/admin/locations/')) {
    const id = decodeURIComponent(cleanPath.slice('/admin/locations/'.length));
    return <LocationEditorPage locationId={id} />;
  }
  if (cleanPath === '/admin/audit') {
    return <AuditHistoryPage />;
  }

  return <HomePage />;
}

export default function App() {
  return (
    <RouterProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </RouterProvider>
  );
}
