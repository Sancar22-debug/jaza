interface ManagedUrl {
  references: number;
  revokeUrl: string;
}

const managedUrls = new Map<string, ManagedUrl>();

export function createManagedAssetUrl(blob: Blob, filenameHint?: string): string {
  const revokeUrl = URL.createObjectURL(blob);
  const url = filenameHint ? `${revokeUrl}#${filenameHint}` : revokeUrl;
  managedUrls.set(url, { references: 1, revokeUrl });
  return url;
}

export function retainManagedAssetUrl(url: string | undefined): void {
  if (!url || !managedUrls.has(url)) return;
  const managed = managedUrls.get(url)!;
  managed.references += 1;
}

export function releaseManagedAssetUrl(url: string | undefined): void {
  if (!url) return;
  const managed = managedUrls.get(url);
  if (!managed) return;

  if (managed.references <= 1) {
    URL.revokeObjectURL(managed.revokeUrl);
    managedUrls.delete(url);
    return;
  }

  managed.references -= 1;
}

export function releaseAllManagedAssetUrls(): void {
  for (const managed of managedUrls.values()) {
    URL.revokeObjectURL(managed.revokeUrl);
  }
  managedUrls.clear();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', releaseAllManagedAssetUrls, { once: true });
}
