import { Buffer } from 'buffer';

if (typeof window !== 'undefined') {
  const win = window as unknown as { Buffer?: typeof Buffer; global?: typeof globalThis };
  if (!win.Buffer) {
    win.Buffer = Buffer;
  }
  if (!win.global) {
    win.global = globalThis;
  }
}
