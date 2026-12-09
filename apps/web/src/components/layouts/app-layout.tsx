import { Outlet } from 'react-router';
import { ThemeToggle } from '@/components/theme/theme-toggle';

export const AppLayout = () => (
  <div className="min-h-screen">
    <header className="border-b bg-card">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
        <span className="font-semibold">Twilio MCP</span>
        <ThemeToggle />
      </div>
    </header>
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Outlet />
    </main>
  </div>
);
