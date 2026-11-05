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
import { AppointmentNotifier } from '@/components/layout/appointment-notifier';
import { ClarityCopilot } from '@/components/ai/clarity-copilot';
import { BottomNav } from '@/components/layout/bottom-nav';
import { PrivacyProvider } from '@/context/privacy-context';
import { cn } from '@/lib/utils';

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
                  {children}
              </main>
          </div>
        </div>
        <AppointmentNotifier />
        {!isSentinel && <ClarityCopilot />}
        {!isSentinel && <BottomNav />}
      </SidebarProvider>
    </PrivacyProvider>
  );
}
