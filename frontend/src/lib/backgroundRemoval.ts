const BACKGROUND_REMOVAL_TIMEOUT_MS = 120_000;

let cachedImageSource = '';
let cachedRemoval: Promise<string> | null = null;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Background removal returned an unreadable image.'));
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error('Could not read the background-removed image.'));
    reader.onabort = () => reject(new Error('Reading the background-removed image was cancelled.'));
    reader.readAsDataURL(blob);
  });
}

async function runProvider(imageSource: string): Promise<Blob> {
  const providerWork = import('@imgly/background-removal').then(({ removeBackground }) =>
    removeBackground(imageSource, {
      device: 'cpu',
      output: { format: 'image/png' },
    }),
  );
  let timeoutId: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(
      () => reject(new Error('Background removal timed out.')),
      BACKGROUND_REMOVAL_TIMEOUT_MS,
    );
  });

  try {
    return await Promise.race([providerWork, timeout]);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
}

export async function removeImageBackground(imageSource: string): Promise<string> {
  if (cachedRemoval && cachedImageSource === imageSource) return cachedRemoval;

  cachedImageSource = imageSource;
  cachedRemoval = (async () => {
    try {
      const resultBlob = await runProvider(imageSource);
      return await blobToDataUrl(resultBlob);
    } catch (error) {
      if (cachedImageSource === imageSource) cachedRemoval = null;
      const message = error instanceof Error ? error.message : 'Unknown background-removal error.';
      throw new Error(`Could not remove the image background: ${message}`);
    }
  })();

  return cachedRemoval;
}
