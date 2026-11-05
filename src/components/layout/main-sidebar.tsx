
"use client";

import { usePathname } from "next/navigation";
import {
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Settings,
  CircleHelp,
  Calendar,
  Notebook,
  ArrowRightLeft,
  Wallet,
  Shapes,
  AreaChart,
  Sparkles,
  Users,
  Flame,
  Compass,
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";

const menuItems = [
  { href: "/", label: "Resumen", icon: LayoutDashboard },
  { href: "/transacciones", label: "Transacciones", icon: ArrowRightLeft },
  { href: "/cuentas", label: "Cuentas", icon: Wallet },
  { href: "/compartido", label: "Finanzas Compartidas", icon: Users },
  { href: "/deseos", label: "Deseos y Prioridades", icon: Sparkles },
  { href: "/sentinel", label: "Sentinel Hub", icon: Compass },
  { href: "/categorias", label: "Categorías", icon: Shapes },
  { href: "/inversiones", label: "Inversiones", icon: AreaChart },
  { href: "/simulador-fire", label: "Simulador F.I.R.E.", icon: Flame },
  { href: "/agenda", label: "Agenda", icon: Calendar },
  { href: "/notas", label: "Notas", icon: Notebook },
];

export function MainSidebar() {
  const pathname = usePathname();

  return (
    <>
      <SidebarHeader>
        <Logo className="text-sidebar-foreground"/>
      </SidebarHeader>
      <SidebarContent>
        <SidebarMenu>
          {menuItems.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                isActive={pathname === item.href}
                tooltip={item.label}
                asChild
              >
                <Link href={item.href} className="flex items-center gap-2.5 w-full h-full group-data-[collapsible=icon]:justify-center cursor-pointer">
                  <item.icon className="h-4 w-4 shrink-0 pointer-events-none" />
                  <span className="truncate group-data-[collapsible=icon]:hidden">{item.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Configuración"
              isActive={pathname === "/configuracion"}
              asChild
            >
              <Link href="/configuracion" className="flex items-center gap-2.5 w-full h-full group-data-[collapsible=icon]:justify-center cursor-pointer">
                <Settings className="h-4 w-4 shrink-0 pointer-events-none" />
                <span className="truncate group-data-[collapsible=icon]:hidden">Configuración</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Contacto y Ayuda"
              isActive={pathname === "/soporte"}
              asChild
            >
              <Link href="/soporte" className="flex items-center gap-2.5 w-full h-full group-data-[collapsible=icon]:justify-center cursor-pointer">
                <CircleHelp className="h-4 w-4 shrink-0 pointer-events-none" />
                <span className="truncate group-data-[collapsible=icon]:hidden">Contacto y Ayuda</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  );
}
