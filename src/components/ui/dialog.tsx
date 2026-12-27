"use client";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

export function Dialog({ open, onOpenChange, title, description, children, className, trigger }: { open?: boolean; onOpenChange?: (o: boolean) => void; title: string; description?: string; children: React.ReactNode; className?: string; trigger?: React.ReactNode }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <D.Trigger asChild>{trigger}</D.Trigger>}
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-[2px] data-[state=open]:animate-in" />
        <D.Content className={cn("fixed left-1/2 top-1/2 z-[81] max-h-[90vh] w-[min(560px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-sm bg-gradient-to-b from-[#2a3f5a] to-[#1b2838] p-6 shadow-2xl shadow-black", className)}>
          <D.Title className="mb-1 text-xl text-white">{title}</D.Title>
          {description ? <D.Description className="mb-4 text-sm text-gd-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
          {children}
          <D.Close className="absolute right-3 top-3 rounded-sm p-1 text-gd-muted hover:bg-white/10 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" />
          </D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
