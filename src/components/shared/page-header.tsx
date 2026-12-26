import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { HeaderBackdrop } from "@/components/shared/header-backdrop";

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  badge?: React.ReactNode;
  roleContent?: React.ReactNode; // optional subtle role badges strip
  children?: React.ReactNode; // primary action buttons (top right)
  quickActions?: React.ReactNode; // secondary shortcut strip below title/description
  bottomContent?: React.ReactNode; // optional KPI grid inside hero banner
  className?: string;
}

const DARK_HEADER_BUTTON_STYLES =
  "[&_button[data-variant=outline]]:!bg-white/[0.10] [&_button[data-variant=outline]]:!border-white/25 [&_button[data-variant=outline]]:!text-white [&_button[data-variant=outline]:hover]:!bg-white/20 [&_button[data-variant=outline]:hover]:!border-white/40 [&_button[data-variant=outline]:hover]:!text-white [&_button[data-variant=outline]_svg]:text-slate-100 [&_button[data-variant=ghost]]:!text-slate-200 [&_button[data-variant=ghost]:hover]:!bg-white/12 [&_button[data-variant=ghost]:hover]:!text-white [&_[data-slot=select-icon]]:text-white [&_[data-slot=select-icon]]:bg-transparent transition-colors";

export function PageHeader({
  title,
  description,
  badge,
  roleContent,
  icon: Icon,
  children,
  quickActions,
  bottomContent,
  className,
}: PageHeaderProps) {
  return (
    <section
      className={cn(
        "relative overflow-hidden -mt-6 -mx-4 sm:-mx-6 lg:-mx-8 xl:-mx-10 px-4 sm:px-6 lg:px-8 xl:px-10 pt-7 bg-gradient-to-b from-[#0F172A] to-[#111C33] border-b border-slate-800 text-white",
        bottomContent ? "pb-8" : "pb-7",
        className
      )}
    >
      <HeaderBackdrop />
      <div className="relative z-10 max-w-7xl mx-auto space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[26px] sm:text-3xl lg:text-[34px] font-extrabold tracking-tight leading-tight text-white text-balance flex items-start gap-3">
                {Icon && (
                  <Icon className="w-6 h-6 sm:w-7 sm:h-7 text-blue-400 shrink-0 mt-1" />
                )}
                <span>{title}</span>
              </h1>
              {badge &&
                (typeof badge === "string" ? (
                  <span className="inline-flex items-center rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-semibold text-blue-200 border border-white/10 shrink-0">
                    {badge}
                  </span>
                ) : (
                  badge
                ))}
            </div>
            {description && (
              <p className="text-xs sm:text-sm text-slate-300/85 max-w-2xl leading-relaxed text-pretty">
                {description}
              </p>
            )}
            {roleContent && <div className="pt-1">{roleContent}</div>}
          </div>

          {children && (
            <div
              className={cn(
                "flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end",
                DARK_HEADER_BUTTON_STYLES
              )}
            >
              {children}
            </div>
          )}
        </div>

        {quickActions && (
          <div
            className={cn(
              "flex flex-wrap items-center gap-2 pt-3 border-t border-white/10",
              DARK_HEADER_BUTTON_STYLES
            )}
          >
            {quickActions}
          </div>
        )}

        {bottomContent && <div className="pt-1">{bottomContent}</div>}
      </div>
    </section>
  );
}
