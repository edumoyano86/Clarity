'use client';

import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { HandCoins, Loader2, Plus, Share2, Users } from 'lucide-react';

interface SharedSpaceOnboardingProps {
  isCreateOpen: boolean;
  setIsCreateOpen: (open: boolean) => void;
  isJoinOpen: boolean;
  setIsJoinOpen: (open: boolean) => void;
  newSpaceName: string;
  setNewSpaceName: (name: string) => void;
  joinCode: string;
  setJoinCode: (code: string) => void;
  isSubmitting: boolean;
  onCreateSpace: () => void;
  onJoinSpace: () => void;
}

export function SharedSpaceOnboarding({
  isCreateOpen,
  setIsCreateOpen,
  isJoinOpen,
  setIsJoinOpen,
  newSpaceName,
  setNewSpaceName,
  joinCode,
  setJoinCode,
  isSubmitting,
  onCreateSpace,
  onJoinSpace,
}: SharedSpaceOnboardingProps) {
  return (
    <div className="container max-w-4xl py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Finanzas Compartidas</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Administra los gastos del hogar, alquiler, súper y salidas en pareja con división automática estilo Splitwise.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 pt-4">
        <Card className="border-primary/20 bg-gradient-to-b from-card to-primary/5 flex flex-col justify-between">
          <CardHeader>
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary mb-2">
              <Users className="h-6 w-6" />
            </div>
            <CardTitle>Crear un Espacio Nuevo</CardTitle>
            <CardDescription>
              Crea un espacio para tu casa o pareja y genera un código de invitación para sumar a la otra persona.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
              <DialogTrigger asChild>
                <Button className="w-full gap-2">
                  <Plus className="h-4 w-4" />
                  Crear Espacio de Hogar
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Crear Espacio Compartido</DialogTitle>
                  <DialogDescription>
                    Asigna un nombre para identificar las finanzas compartidas.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 py-2">
                  <Label htmlFor="space-name">Nombre del Espacio</Label>
                  <Input
                    id="space-name"
                    placeholder="Ej: Casa Depto 4B, Finanzas Edu & Sofi"
                    value={newSpaceName}
                    onChange={(e) => setNewSpaceName(e.target.value)}
                  />
                </div>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setIsCreateOpen(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={onCreateSpace} disabled={isSubmitting}>
                    {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                    Crear Espacio
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardFooter>
        </Card>

        <Card className="border-border flex flex-col justify-between">
          <CardHeader>
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground mb-2">
              <Share2 className="h-6 w-6" />
            </div>
            <CardTitle>Unirme con Código</CardTitle>
            <CardDescription>
              ¿Tu pareja o conviviente ya creó un espacio en Clarity? Ingresa el código de invitación para unirte.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Dialog open={isJoinOpen} onOpenChange={setIsJoinOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="w-full gap-2">
                  <HandCoins className="h-4 w-4" />
                  Ingresar Código de Invitación
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Unirse a un Espacio Compartido</DialogTitle>
                  <DialogDescription>
                    Ingresa el código que te compartieron (ej: HOGAR-4891).
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 py-2">
                  <Label htmlFor="invite-code">Código de Invitación</Label>
                  <Input
                    id="invite-code"
                    placeholder="HOGAR-XXXX"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  />
                </div>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setIsJoinOpen(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={onJoinSpace} disabled={isSubmitting || !joinCode.trim()}>
                    {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                    Unirme
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
