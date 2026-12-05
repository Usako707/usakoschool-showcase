declare module "fontkit" {
  export type FontkitCommand = { command: string; args: number[] };

  export type FontkitFont = {
    unitsPerEm: number;
    layout(text: string): {
      glyphs: Array<{ path: { commands: FontkitCommand[] } }>;
      positions: Array<{ xAdvance: number; xOffset: number; yOffset: number }>;
    };
  };

  export function create(buffer: Uint8Array): FontkitFont;
}
