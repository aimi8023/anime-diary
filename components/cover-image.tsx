"use client";

import { useState } from "react";
import type { SyntheticEvent } from "react";
import Image from "next/image";

interface CoverImageProps {
  src: string;
  /** 替代文本；空字符串表示纯装饰图片。 */
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
  loading?: "eager" | "lazy";
  /** 加载失败占位中展示的标题；缺省时从 alt 中去掉“封面”后缀。 */
  fallbackLabel?: string;
  /**
   * hidden：失败时整块隐藏（用于装饰性模糊背景）；
   * placeholder（默认）：失败时显示标题首字占位海报。
   */
  fallbackMode?: "placeholder" | "hidden";
  /**
   * 开启智能比例拟合：
   * - 常规竖版海报用 object-cover object-top 保住人物头脸；
   * - 遇到接近正方或横版的封面（宽高比 > 0.92）自动切换为
   *   同图柔光模糊铺底 + object-contain 完整呈现，避免把两侧人物裁切出画。
   */
  smartFit?: boolean;
}

function placeholderTitle(label: string): string {
  const cleaned = label.replace(/封面$/, "").trim();
  return cleaned ? cleaned[0] : "◌";
}

/**
 * 外链封面的统一入口：封面 URL 由管理员填写，随时可能失效。
 * 加载失败时不再露出破图图标，而是回退到占位海报或整块隐藏。
 */
export default function CoverImage({
  src,
  alt,
  sizes,
  className,
  priority,
  loading,
  fallbackLabel,
  fallbackMode = "placeholder",
  smartFit = false,
}: CoverImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [wideSrc, setWideSrc] = useState<string | null>(null);
  const failed = failedSrc === src;
  const isWideCover = smartFit && wideSrc === src;

  if (failed) {
    if (fallbackMode === "hidden") return null;
    const label = fallbackLabel ?? alt;
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#fdeef5] to-[#e8f2fc]">
        <span
          aria-hidden="true"
          className="text-3xl font-bold tracking-tight text-[var(--ink-subtle)]"
        >
          {placeholderTitle(label)}
        </span>
        <span className="px-2 text-center text-[10px] font-semibold text-[var(--ink-subtle)]">
          封面暂缺
        </span>
      </div>
    );
  }

  function handleLoad(event: SyntheticEvent<HTMLImageElement>) {
    if (!smartFit) return;
    const img = event.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      const ratio = img.naturalWidth / img.naturalHeight;
      setWideSrc(ratio > 0.92 ? src : null);
    }
  }

  if (isWideCover) {
    return (
      <>
        {/* 宽图/方图用同图柔光模糊铺满画框底色，消除生硬黑边或白边 */}
        <Image
          alt=""
          aria-hidden="true"
          className="scale-125 object-cover opacity-80 blur-xl brightness-95"
          fill
          loading={loading}
          sizes={sizes}
          src={src}
          unoptimized
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/18"
        />
        <Image
          alt={alt}
          className="object-contain p-1 drop-shadow-[0_6px_16px_rgba(24,20,42,0.34)] transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          fill
          loading={loading}
          onError={() => setFailedSrc(src)}
          onLoad={handleLoad}
          priority={priority}
          sizes={sizes}
          src={src}
          unoptimized
        />
      </>
    );
  }

  return (
    <Image
      alt={alt}
      className={className}
      fill
      loading={loading}
      onError={() => setFailedSrc(src)}
      onLoad={handleLoad}
      priority={priority}
      sizes={sizes}
      src={src}
      unoptimized
    />
  );
}
