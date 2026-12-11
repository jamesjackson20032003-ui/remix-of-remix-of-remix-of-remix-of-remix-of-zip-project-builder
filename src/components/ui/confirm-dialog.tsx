import { useCallback, useRef, useState } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

/** In-game replacement for the browser's confirm(): `await confirm({...})` resolves true only on the confirm button. */
export function useConfirm() {
  const [req, setReq] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const settle = (ok: boolean) => { resolver.current?.(ok); resolver.current = null; setReq(null); };
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setReq(o);
  }), []);
  const dialog = (
    <AlertDialog.Root open={!!req} onOpenChange={(o) => { if (!o) settle(false); }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[120] bg-background/70 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <AlertDialog.Content className="hud-panel fixed left-1/2 top-1/2 z-[120] flex w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 p-4 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <AlertDialog.Title className="text-base font-semibold">{req?.title}</AlertDialog.Title>
          {req?.description ? <AlertDialog.Description className="text-sm text-muted-foreground">{req.description}</AlertDialog.Description> : <AlertDialog.Description className="sr-only">{req?.title}</AlertDialog.Description>}
          <div className="mt-1 flex justify-end gap-2">
            <AlertDialog.Cancel className={buttonVariants({ variant: "outline", size: "sm" })}>{req?.cancelLabel ?? "Cancel"}</AlertDialog.Cancel>
            <AlertDialog.Action className={cn(buttonVariants({ variant: req?.destructive ? "destructive" : "default", size: "sm" }))}
              onClick={(e) => { e.preventDefault(); settle(true); }}>{req?.confirmLabel ?? "Continue"}</AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
  return [confirm, dialog] as const;
}
