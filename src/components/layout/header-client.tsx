'use client';

import React, { useRef, useState, useEffect } from 'react';
import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth, useUser, useFirestore } from '@/firebase';
import { signOut, updateProfile } from 'firebase/auth';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { NotificationsPopover } from '@/components/layout/notifications-popover';
import { usePrivacy } from '@/context/privacy-context';
import { Button } from '@/components/ui/button';
import { Eye, EyeOff } from 'lucide-react';

export default function HeaderClient() {
  const { user } = useUser();
  const auth = useAuth();
  const firestore = useFirestore();
  const router = useRouter();
  const { toast } = useToast();
  const { isPrivate, togglePrivacy } = usePrivacy();
  const [avatarSrc, setAvatarSrc] = useState<string>(user?.photoURL || "https://picsum.photos/seed/user/40/40");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user?.photoURL) {
      setAvatarSrc(user.photoURL);
    } else if (firestore && user?.uid) {
      getDoc(doc(firestore, 'users', user.uid)).then((snap) => {
        if (snap.exists() && snap.data()?.photoURL) {
          setAvatarSrc(snap.data()?.photoURL);
        }
      }).catch(() => {});
    }
  }, [user, firestore]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.push('/login');
    } catch (error) {
      console.error('Error al cerrar sesión:', error);
    }
  };

  const handleAvatarClick = () => {
    fileInputRef.current?.click();
  };

  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_SIZE = 128;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_SIZE) {
            height *= MAX_SIZE / width;
            width = MAX_SIZE;
          }
        } else {
          if (height > MAX_SIZE) {
            width *= MAX_SIZE / height;
            height = MAX_SIZE;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && user && firestore) {
      try {
        const compressedBase64 = await compressImage(file);
        setAvatarSrc(compressedBase64);

        await setDoc(doc(firestore, 'users', user.uid), {
          photoURL: compressedBase64,
        }, { merge: true });

        if (auth?.currentUser) {
          await updateProfile(auth.currentUser, {
            photoURL: compressedBase64,
          });
        }

        toast({
          title: 'Foto actualizada',
          description: 'Tu imagen de perfil se guardó exitosamente.',
        });
      } catch (err) {
        console.error('Error al guardar avatar:', err);
        toast({
          title: 'Error',
          description: 'No se pudo guardar la imagen de perfil.',
          variant: 'destructive',
        });
      }
    }
  };

  return (
    <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b bg-background/80 px-4 backdrop-blur-sm sm:px-6">
      <div className="md:hidden">
        <SidebarTrigger />
      </div>
      <div className="flex-1">
        {/* Can add breadcrumbs or page title here */}
      </div>

      {/* Modo Privacidad (Ocultar Saldos) */}
      <Button
        variant="ghost"
        size="icon"
        onClick={togglePrivacy}
        className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
        title={isPrivate ? "Mostrar saldos reales" : "Ocultar saldos (Modo Privacidad)"}
      >
        {isPrivate ? <EyeOff className="h-4 w-4 text-primary" /> : <Eye className="h-4 w-4" />}
      </Button>

      {/* Centro Proactivo de Notificaciones */}
      <NotificationsPopover />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Avatar className="cursor-pointer">
            <AvatarImage src={avatarSrc} alt={user?.email || 'Usuario'} />
            <AvatarFallback>{user?.email?.[0].toUpperCase() || 'U'}</AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{user?.email || 'Mi Cuenta'}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleAvatarClick}>
            Cambiar Imagen
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/configuracion">Configuración</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/soporte">Soporte y Ayuda</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleLogout}>Cerrar Sesión</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        className="hidden"
        accept="image/*"
      />
    </header>
  );
}
