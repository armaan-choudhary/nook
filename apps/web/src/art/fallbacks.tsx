"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import type { SceneAsset } from "@/art/manifest";

export interface ArtAssetImageProps {
  asset: SceneAsset;
  basePath: string;
  alt: string;
  className?: string;
  decorative?: boolean;
  style?: CSSProperties;
}

function buildAssetSrc(basePath: string, file: string): string {
  const base = basePath.trim().replace(/\/+$/, "");
  const path = file.trim().replace(/^\/+/, "");
  return `${base}/${path}`;
}

/** Render one supplied sprite without synthesizing replacement artwork. */
export function ArtAssetImage({
  asset,
  basePath,
  alt,
  className,
  decorative = false,
  style,
}: ArtAssetImageProps): ReactElement {
  const path = buildAssetSrc(basePath, asset.file);
  const src = asset.sha256 ? `${path}?sha256=${asset.sha256}` : path;
  const imgRef = useRef<HTMLImageElement>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const img = imgRef.current;
    setMissing(Boolean(img && img.complete && img.naturalWidth === 0));
  }, [src]);

  return (
    <img
      ref={imgRef}
      src={src}
      alt={decorative ? "" : alt}
      aria-hidden={decorative ? true : undefined}
      data-art-missing={missing || undefined}
      width={asset.size[0]}
      height={asset.size[1]}
      className={className}
      style={style}
      draggable={false}
      onLoad={() => setMissing(false)}
      onError={() => setMissing(true)}
    />
  );
}
