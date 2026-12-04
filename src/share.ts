// Hands a file to the phone's share sheet (text/email/Drive/AirDrop), or
// downloads it where sharing is not available (desktop). Plain text is shared
// the same way on phones and copied to the clipboard on desktop.

export type ShareResult = 'shared' | 'downloaded' | 'cancelled';

export async function shareFile(blob: Blob, fileName: string, type: string): Promise<ShareResult> {
  const file = new File([blob], fileName, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled';
      // Fall through to download if sharing fails for another reason.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

export async function shareText(text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  // Desktop browsers may offer a share dialog too, but there copying is wanted.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled';
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
