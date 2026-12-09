'use client';
import { useUser } from '@/firebase';
import Header from "@/components/layout/header";
import { MainSidebar } from "@/components/layout/main-sidebar";
import {
  Sidebar,
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import { useRouter, usePathname } from 'next/navigation';
import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { BottomNav } from '@/components/layout/bottom-nav';
import { PrivacyProvider } from '@/context/privacy-context';
import { UserPreferencesProvider } from '@/context/user-preferences-context';
import { cn } from '@/lib/utils';

const AppointmentNotifier = dynamic(
  () => import('@/components/layout/appointment-notifier').then((m) => m.AppointmentNotifier),
  { ssr: false }
);
const ClarityCopilot = dynamic(
  () => import('@/components/ai/clarity-copilot').then((m) => m.ClarityCopilot),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import('@/components/layout/command-palette').then((m) => m.CommandPalette),
  { ssr: false }
);
const RecurringAutoRunner = dynamic(
  () => import('@/components/layout/recurring-auto-runner').then((m) => m.RecurringAutoRunner),
  { ssr: false }
);
const OfflineStatusBanner = dynamic(
  () => import('@/components/layout/offline-status-banner').then((m) => m.OfflineStatusBanner),
  { ssr: false }
);

function SentinelSidebarController({ isSentinel }: { isSentinel: boolean }) {
  const { setOpen } = useSidebar();
  useEffect(() => {
    if (isSentinel) {
      setOpen(false);
    }
  }, [isSentinel, setOpen]);
  return null;
}

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const isSentinel = pathname === '/sentinel' || pathname?.startsWith('/sentinel');

  useEffect(() => {
    // Only redirect if loading is complete and there's no user.
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  // While loading, or if no user, show a loading message.
  // This prevents rendering children that might depend on the user.
  if (isUserLoading || !user) {
    return (
       <div className="flex h-screen w-full items-center justify-center">
        <p>Verificando sesión...</p>
      </div>
    );
  }

  // Render children only when loading is complete and user exists.
  return (
    <PrivacyProvider>
      <UserPreferencesProvider>
        <SidebarProvider defaultOpen={!isSentinel} className={cn("w-full flex-1 min-h-screen", isSentinel && "bg-zinc-950")}>
          <SentinelSidebarController isSentinel={Boolean(isSentinel)} />
          <div className={cn("flex min-h-screen w-full flex-1", isSentinel && "bg-zinc-950 text-zinc-100")}>
            <Sidebar collapsible="icon">
              <MainSidebar />
            </Sidebar>
            <div className="flex flex-col w-full min-w-0 flex-1">
                <Header />
                <main className={cn(
                  "flex-1 overflow-auto w-full",
                  isSentinel ? "p-0 pb-0 md:pb-0 bg-zinc-950" : "p-4 sm:p-6 lg:p-8 pb-20 md:pb-8"
                )}>
                    <OfflineStatusBanner />
                    {children}
                </main>
            </div>
          </div>
          <AppointmentNotifier />
          <RecurringAutoRunner />
          <CommandPalette />
          {!isSentinel && <ClarityCopilot />}
          {!isSentinel && <BottomNav />}
        </SidebarProvider>
      </UserPreferencesProvider>
    </PrivacyProvider>
  );
}
