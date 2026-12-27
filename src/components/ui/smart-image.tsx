"use client";

import NextImage from "next/image";
import { useState, type ReactNode } from "react";

const OPTIMIZABLE = new Set([
  "raw.githubusercontent.com",
  "user-images.githubusercontent.com",
  "private-user-images.githubusercontent.com",
  "repository-images.githubusercontent.com",
  "cloud.githubusercontent.com",
  "camo.githubusercontent.com",
  "avatars.githubusercontent.com",
  "opengraph.githubassets.com",
  "github.com",
]);

type Props = {
  src: string;
  alt: string;
  fill?: boolean;
  sizes?: string;
  className?: string;
  priority?: boolean;
  width?: number;
  height?: number;
  /** Rendered if the image cannot be loaded at all (e.g. the remote host is down or the file was removed). */
  fallback?: ReactNode;
};

/**
 * next/image for local and allow-listed GitHub hosts; a lazy plain <img> for anything else
 * (README images can live anywhere). If the optimizer fails, it retries the original URL
 * directly, and if that fails too it renders `fallback` (or nothing) instead of a broken image.
 */
export default function SmartImage({ src, alt, fill, sizes, className, priority, width, height, fallback = null }: Props) {
  const [stage, setStage] = useState<"optimized" | "direct" | "failed">(() => (isOptimizable(src) ? "optimized" : "direct"));
  if (stage === "failed") return <>{fallback}</>;
  if (stage === "optimized") {
    return (
      <NextImage
        src={src}
        alt={alt}
        fill={fill}
        sizes={sizes}
        className={className}
        priority={priority}
        width={fill ? undefined : (width ?? 640)}
        height={fill ? undefined : (height ?? 360)}
        onError={() => setStage(src.startsWith("/") ? "failed" : "direct")}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      className={className}
      width={width}
      height={height}
      onError={() => setStage("failed")}
      style={fill ? { position: "absolute", inset: 0, width: "100%", height: "100%" } : undefined}
    />
  );
}

function isOptimizable(src: string) {
  if (src.startsWith("/")) return true;
  try {
    return OPTIMIZABLE.has(new URL(src).hostname);
  } catch {
    return false;
  }
}
