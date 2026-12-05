let fontPromise: Promise<Uint8Array> | null = null;

function loadFontBytes(): Promise<Uint8Array> {
  if (!fontPromise) {
    fontPromise = fetch("/fonts/Marelle-Regular.ttf")
      .then(async (response) => {
        if (!response.ok) throw new Error("font");
        return new Uint8Array(await response.arrayBuffer());
      })
      .catch((error: unknown) => {
        fontPromise = null;
        throw error;
      });
  }
  return fontPromise;
}

export async function cursiveImagesFor(words: readonly string[]): Promise<Record<string, string>> {
  const { rasterizeCursiveWords } = await import("@/lib/vocabulaire/cursive-raster");
  return rasterizeCursiveWords(words, await loadFontBytes());
}
