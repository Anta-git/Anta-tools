import { LIMITS } from '../../../shared/canvas/protocol';

const LONGEST_SIDE = 1600;

export interface Shrunk {
  blob: Blob;
  width: number;
  height: number;
}

/**
 * Redraws a picture small enough to send. A phone photo can be 10 MB, and
 * redrawing also drops anything hidden in the file, such as where it was taken.
 */
export async function shrink(file: Blob): Promise<Shrunk> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('That file isn’t a picture this browser can open.');
  });
  try {
    for (let longest = LONGEST_SIDE; longest >= 200; longest /= 1.5) {
      const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      // Safari can't write WebP and quietly makes a PNG instead, which may be too big.
      for (const type of ['image/webp', 'image/jpeg']) {
        const blob = await encode(bitmap, width, height, type);
        if (blob && blob.size <= LIMITS.pictureBytes) return { blob, width, height };
      }
    }
  } finally {
    bitmap.close();
  }
  throw new Error('That picture is too big.');
}

function encode(bitmap: ImageBitmap, width: number, height: number, type: string): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  if (type === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => { canvas.toBlob(resolve, type, 0.85); });
}
