'use client';

import { useState, type ImgHTMLAttributes } from 'react';

/** YouTube no genera maxresdefault para todos los videos: se cae a hqdefault. */
function fallbackFor(src: string): string | null {
  if (src.includes('i.ytimg.com') && src.endsWith('/maxresdefault.jpg')) return src.replace('/maxresdefault.jpg', '/hqdefault.jpg');
  return null;
}

export function Img({ src, alt = '', ...rest }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const [current, setCurrent] = useState(src);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- imágenes externas con origen en la CSP, sin optimizador
    <img
      {...rest}
      src={current}
      alt={alt}
      decoding="async"
      onError={() => {
        const next = fallbackFor(current);
        if (next) setCurrent(next);
        else setFailed(true);
      }}
    />
  );
}
