"use client";

import { useMemo } from "react";
import { encodeCode128B, isValidCode128B } from "@/lib/barcode";
import { cn } from "@/lib/utils";

interface Code128BarcodeProps {
  value: string;
  height?: number;
  moduleWidth?: number;
  showText?: boolean;
  fontSize?: number;
  className?: string;
}

export function Code128Barcode({
  value,
  height = 56,
  moduleWidth = 1.8,
  showText = true,
  fontSize = 11,
  className,
}: Code128BarcodeProps) {
  const encoded = useMemo(() => {
    const trimmed = String(value || "").trim();
    if (!isValidCode128B(trimmed)) return null;
    try {
      return encodeCode128B(trimmed);
    } catch {
      return null;
    }
  }, [value]);

  if (!encoded) {
    return (
      <div
        className={cn(
          "rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-400",
          className
        )}
      >
        Masukkan kode ASCII standar untuk pratinjau barcode
      </div>
    );
  }

  const svgWidth = Math.round(encoded.totalModules * moduleWidth * 100) / 100;
  const textAreaHeight = showText ? fontSize + 10 : 0;
  const svgHeight = height + textAreaHeight;

  let cursorModules = 10;
  const rects: Array<{ key: number; x: number; w: number }> = [];

  for (let i = 0; i < encoded.bars.length; i++) {
    const widthModules = encoded.bars[i];
    if (i % 2 === 0) {
      rects.push({
        key: i,
        x: Math.round(cursorModules * moduleWidth * 100) / 100,
        w: Math.round(widthModules * moduleWidth * 100) / 100,
      });
    }
    cursorModules += widthModules;
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      width="100%"
      height={svgHeight}
      role="img"
      aria-label={`Barcode ${encoded.value}`}
      shapeRendering="crispEdges"
      className={cn("max-w-full select-none", className)}
    >
      <rect x={0} y={0} width={svgWidth} height={svgHeight} fill="#FFFFFF" />
      {rects.map((r) => (
        <rect
          key={r.key}
          x={r.x}
          y={0}
          width={r.w}
          height={height}
          fill="#0F172A"
        />
      ))}
      {showText && (
        <text
          x={svgWidth / 2}
          y={height + fontSize + 4}
          textAnchor="middle"
          fontFamily="var(--font-mono), ui-monospace, monospace"
          fontSize={fontSize}
          fontWeight={600}
          letterSpacing="0.06em"
          fill="#0F172A"
        >
          {encoded.value}
        </text>
      )}
    </svg>
  );
}
