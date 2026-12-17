import { createRouter } from "@tanstack/react-router";
import { AppErrorComponent } from "@/lib/error-component";
import { previewPathRewrite } from "@/lib/preview-path-prefix";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const nonce = readCspNonce();
  return createRouter({
    routeTree,
    rewrite: previewPathRewrite(),
    defaultErrorComponent: AppErrorComponent,
    ssr: nonce ? { nonce } : undefined,
  });
}

function readCspNonce(): string | undefined {
  if (typeof document !== "undefined") {
    for (const script of Array.from(document.scripts)) {
      if (script.nonce) return script.nonce;
    }
    return undefined;
  }
  const store = (globalThis as { __goharonCspNonce?: { getStore?: () => string | undefined } }).__goharonCspNonce;
  const nonce = store?.getStore?.();
  return nonce || undefined;
}
