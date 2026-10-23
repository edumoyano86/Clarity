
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
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";

const menuItems = [
  { href: "/", label: "Resumen", icon: LayoutDashboard },
  { href: "/transacciones", label: "Transacciones", icon: ArrowRightLeft },
  { href: "/cuentas", label: "Cuentas", icon: Wallet },
  { href: "/compartido", label: "Finanzas Compartidas", icon: Users },
  { href: "/deseos", label: "Deseos y Prioridades", icon: Sparkles },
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
        <Logo className="text-sidebar-foreground group-data-[collapsible=icon]:hidden"/>
      </SidebarHeader>
      <SidebarContent>
        <SidebarMenu>
          {menuItems.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                isActive={pathname === item.href}
                tooltip={item.label}
                icon={<item.icon />}
                asChild
              >
                <Link href={item.href}>{item.label}</Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              icon={<Settings />}
              tooltip="Configuración"
              isActive={pathname === "/configuracion"}
              asChild
            >
              <Link href="/configuracion">Configuración</Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              icon={<CircleHelp />}
              tooltip="Contacto y Ayuda"
              isActive={pathname === "/soporte"}
              asChild
            >
              <Link href="/soporte">Contacto y Ayuda</Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  );
}
