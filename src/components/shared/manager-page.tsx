'use client';

import { Button } from "@/components/ui/button";
import { PlusCircle } from "lucide-react";

interface ManagerPageProps {
    title: string;
    description: string;
    buttonLabel: string;
    onButtonClick: () => void;
    secondaryAction?: React.ReactNode;
    children: React.ReactNode;
}

export function ManagerPage({ title, description, buttonLabel, onButtonClick, secondaryAction, children }: ManagerPageProps) {
    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold font-headline">{title}</h1>
                    <p className="text-muted-foreground">{description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {secondaryAction}
                    <Button onClick={onButtonClick}>
                        <PlusCircle className="mr-2 h-4 w-4" />
                        {buttonLabel}
                    </Button>
                </div>
            </div>
            {children}
        </div>
    )
}
