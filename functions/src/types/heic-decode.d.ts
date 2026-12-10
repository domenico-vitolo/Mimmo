// heic-decode ships no types. It decodes HEIC (HEVC) photos to RGBA pixels.
declare module 'heic-decode' {
  export default function decode(opts: {
    buffer: Uint8Array | ArrayBuffer;
  }): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
}
