/**
 * Client-side automatic background removal (cut-out) for student ID photos.
 * Samples upper perimeter pixels to identify dominant studio backdrop colors,
 * protects skin tones and interior foreground pixels at full opacity (alpha 255),
 * applies subtle 1px edge feathering, and trims excess transparent margins.
 */

function isWarmSkinPixel(r: number, g: number, b: number): boolean {
  return r > 85 && r - b > 20 && r - g > 8;
}

export async function removePhotoBackground(
  sourceDataUrl: string,
  tolerance = 24
): Promise<string> {
  const safeTolerance = Math.max(8, Math.min(55, tolerance));
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 560;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve(sourceDataUrl);
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;

      // Check if image already has substantial transparency along perimeter
      let transparentBorderCount = 0;
      let checkedBorderCount = 0;
      for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 24))) {
        checkedBorderCount++;
        if (data[x * 4 + 3] < 40) transparentBorderCount++;
      }
      if (checkedBorderCount > 0 && transparentBorderCount / checkedBorderCount > 0.65) {
        resolve(trimTransparentCanvas(canvas, ctx, imageData));
        return;
      }

      // Sample top edge & upper 38% of left/right edges so student shoulders/uniforms don't pollute palette
      const samples: [number, number, number][] = [];
      const stepX = Math.max(1, Math.floor(w / 28));
      const stepY = Math.max(1, Math.floor(h / 24));
      for (let x = 0; x < w; x += stepX) {
        for (const y of [0, Math.min(h - 1, 2)]) {
          const idx = (y * w + x) * 4;
          if (data[idx + 3] > 20) samples.push([data[idx], data[idx + 1], data[idx + 2]]);
        }
      }
      const upperMaxY = Math.max(4, Math.floor(h * 0.38));
      for (let y = 0; y < upperMaxY; y += stepY) {
        for (const x of [0, Math.max(0, w - 1)]) {
          const idx = (y * w + x) * 4;
          if (data[idx + 3] > 20) samples.push([data[idx], data[idx + 1], data[idx + 2]]);
        }
      }

      if (samples.length === 0) {
        resolve(canvas.toDataURL('image/png'));
        return;
      }

      // Quantize samples to keep only dominant backdrop colors (prevents rare foreground corner spills)
      const buckets = new Map<string, { count: number; sumR: number; sumG: number; sumB: number }>();
      for (const [r, g, b] of samples) {
        const key = `${Math.round(r / 16)}-${Math.round(g / 16)}-${Math.round(b / 16)}`;
        const prev = buckets.get(key);
        if (prev) {
          prev.count += 1;
          prev.sumR += r;
          prev.sumG += g;
          prev.sumB += b;
        } else {
          buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
        }
      }

      const sortedBuckets = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
      const minCount = Math.max(2, Math.floor(samples.length * 0.08));
      const palette: [number, number, number][] = sortedBuckets
        .filter((b, idx) => idx === 0 || b.count >= minCount)
        .slice(0, 5)
        .map((b) => [
          Math.round(b.sumR / b.count),
          Math.round(b.sumG / b.count),
          Math.round(b.sumB / b.count),
        ]);

      const backdropIsWarmSkin = palette.some(([r, g, b]) => isWarmSkinPixel(r, g, b));

      const minPaletteDist = (idx: number): number => {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        let best = Infinity;
        for (let i = 0; i < palette.length; i++) {
          const p = palette[i];
          const dr = r - p[0];
          const dg = g - p[1];
          const db = b - p[2];
          const d = Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
          if (d < best) best = d;
        }
        return best;
      };

      const visited = new Uint8Array(w * h);
      const cleared = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const isBackgroundPixel = (idx: number, threshold: number): boolean => {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        if (!backdropIsWarmSkin && isWarmSkinPixel(r, g, b)) {
          return false;
        }
        return minPaletteDist(idx) <= threshold;
      };

      const trySeed = (x: number, y: number) => {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const pos = y * w + x;
        if (visited[pos]) return;
        if (isBackgroundPixel(pos * 4, safeTolerance * 1.15)) {
          visited[pos] = 1;
          queue[tail++] = pos;
        }
      };

      // Seed top, left, and right perimeter pixels
      for (let x = 0; x < w; x++) {
        trySeed(x, 0);
        trySeed(x, 1);
      }
      for (let y = 0; y < h; y++) {
        trySeed(0, y);
        trySeed(w - 1, y);
      }

      while (head < tail) {
        const pos = queue[head++];
        const x = pos % w;
        const y = (pos - x) / w;
        const idx = pos * 4;

        // Only clear strictly matching backdrop pixels; never fade interior subject pixels
        if (isBackgroundPixel(idx, safeTolerance)) {
          data[idx + 3] = 0;
          cleared[pos] = 1;
        }

        const neighbors: [number, number][] = [
          [x + 1, y],
          [x - 1, y],
          [x, y + 1],
          [x, y - 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const nPos = ny * w + nx;
          if (visited[nPos]) continue;
          const nIdx = nPos * 4;
          const localDiff = Math.hypot(
            data[nIdx] - data[idx],
            data[nIdx + 1] - data[idx + 1],
            data[nIdx + 2] - data[idx + 2]
          );
          if (
            isBackgroundPixel(nIdx, safeTolerance) ||
            (cleared[pos] && localDiff <= 8 && isBackgroundPixel(nIdx, safeTolerance * 1.15))
          ) {
            visited[nPos] = 1;
            queue[tail++] = nPos;
          }
        }
      }

      // Subtle 1px edge smoothing ONLY directly adjacent to cleared backdrop
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const pos = y * w + x;
          if (cleared[pos]) continue;
          const idx = pos * 4;
          if (data[idx + 3] === 0) continue;
          let clearedNeighbors = 0;
          if (cleared[pos - 1]) clearedNeighbors++;
          if (cleared[pos + 1]) clearedNeighbors++;
          if (cleared[pos - w]) clearedNeighbors++;
          if (cleared[pos + w]) clearedNeighbors++;
          if (clearedNeighbors >= 2 && isBackgroundPixel(idx, safeTolerance * 1.35)) {
            data[idx + 3] = Math.round(data[idx + 3] * 0.78);
          }
        }
      }

      ctx.putImageData(imageData, 0, 0);
      resolve(trimTransparentCanvas(canvas, ctx, imageData));
    };
    img.onerror = () => resolve(sourceDataUrl);
    img.src = sourceDataUrl;
  });
}

function trimTransparentCanvas(
  sourceCanvas: HTMLCanvasElement,
  _ctx: CanvasRenderingContext2D,
  imageData: ImageData
): string {
  const { width: w, height: h, data } = imageData;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return sourceCanvas.toDataURL('image/png');
  }

  const padX = 4;
  const padTop = 4;
  const cropX = Math.max(0, minX - padX);
  const cropY = Math.max(0, minY - padTop);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + padX * 2);
  const cropH = Math.min(h - cropY, maxY - minY + 1 + padTop);

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext('2d');
  if (!outCtx) return sourceCanvas.toDataURL('image/png');
  outCtx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out.toDataURL('image/png');
}

export function createStudentPortraitSvgDataUrl(
  initials: string,
  shirtColor: string,
  skinTone = '#F1C29B',
  hairColor = '#1E293B',
  hijab = false
): string {
  const safeInitials = initials.replace(/[<>&"]/g, '').slice(0, 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="28 52 184 228" width="184" height="228">
    <!-- Transparent cut-out portrait silhouette -->
    <g>
      <!-- Shoulders / Uniform -->
      <path d="M35 280 C38 214, 72 194, 120 194 C168 194, 202 214, 205 280 Z" fill="${shirtColor}"/>
      <path d="M96 196 L120 232 L144 196 Z" fill="#FFFFFF"/>
      <path d="M114 218 L120 264 L126 218 Z" fill="#059669"/>
      <!-- Neck -->
      <rect x="103" y="156" width="34" height="44" rx="14" fill="${skinTone}"/>
      ${
        hijab
          ? `<path d="M64 114 C64 56, 176 56, 176 114 L182 212 C158 232, 82 232, 58 212 Z" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>`
          : `<path d="M68 106 C68 54, 172 54, 172 106 C172 80, 150 64, 120 64 C90 64, 68 80, 68 106 Z" fill="${hairColor}"/>`
      }
      <!-- Face -->
      <ellipse cx="120" cy="116" rx="42" ry="50" fill="${skinTone}"/>
      ${
        !hijab
          ? `<path d="M76 102 C78 60, 162 60, 164 102 C148 82, 92 82, 76 102 Z" fill="${hairColor}"/>`
          : `<path d="M78 104 C82 68, 158 68, 162 104 C146 84, 94 84, 78 104 Z" fill="#F8FAFC"/>`
      }
      <!-- Eyes & Smile -->
      <circle cx="103" cy="116" r="4" fill="#1E293B"/>
      <circle cx="137" cy="116" r="4" fill="#1E293B"/>
      <path d="M107 138 Q120 148 133 138" fill="none" stroke="#9A3412" stroke-width="3" stroke-linecap="round"/>
      <!-- Subtle badge monogram -->
      <text x="155" y="252" font-family="sans-serif" font-size="13" font-weight="700" fill="rgba(255,255,255,0.85)">${safeInitials}</text>
    </g>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
