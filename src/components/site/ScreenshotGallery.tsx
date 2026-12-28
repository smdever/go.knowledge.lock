"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { GALLERY_SHOTS, type GalleryShot } from "./content";

const EASE = [0.22, 1, 0.36, 1] as const;
const PHONE = "(max-width: 639px)";

function ShotPicture({
  shot,
  className,
  usePhoneVariants = false,
  eager = false,
}: {
  shot: GalleryShot;
  className: string;
  usePhoneVariants?: boolean;
  eager?: boolean;
}) {
  return (
    <picture className="block h-full w-full">
      {usePhoneVariants && shot.darkPhoneSrc ? (
        <source srcSet={shot.darkPhoneSrc} media={`${PHONE} and (prefers-color-scheme: dark)`} />
      ) : null}
      {usePhoneVariants && shot.phoneSrc ? <source srcSet={shot.phoneSrc} media={PHONE} /> : null}
      {shot.darkSrc ? <source srcSet={shot.darkSrc} media="(prefers-color-scheme: dark)" /> : null}
      <img
        src={shot.src}
        alt={shot.alt}
        width={shot.width}
        height={shot.height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
        className={className}
      />
    </picture>
  );
}

/** Asymmetric 12-column editorial span pattern (7/5, 5/7, ...) so tiles feel composed rather than repetitive. */
function spanClass(index: number, total: number): string {
  if (total === 1) return "md:col-span-12";
  if (total === 3 && index === 0) return "md:col-span-12";
  const pos = index % 4;
  return pos === 0 || pos === 3 ? "md:col-span-7" : "md:col-span-5";
}

export default function ScreenshotGallery({ shots = GALLERY_SHOTS }: { shots?: GalleryShot[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  const triggerRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastOpenedRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const touchStartX = useRef<number | null>(null);

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const total = shots.length;
  const active = openIndex !== null ? shots[openIndex] : null;

  const openAt = useCallback((idx: number) => {
    lastOpenedRef.current = idx;
    setDirection(1);
    setOpenIndex(idx);
  }, []);

  const close = useCallback(() => {
    setOpenIndex(null);
  }, []);

  const step = useCallback(
    (delta: 1 | -1) => {
      setDirection(delta);
      setOpenIndex((prev) => (prev === null ? null : (prev + delta + total) % total));
    },
    [total]
  );

  const jumpTo = useCallback((idx: number) => {
    setOpenIndex((prev) => {
      if (prev === null || prev === idx) return idx;
      setDirection(idx > prev ? 1 : -1);
      return idx;
    });
  }, []);

  const isOpen = openIndex !== null;

  // Body scroll lock, keyboard navigation, focus trap and focus restoration.
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    const returnTarget = lastOpenedRef.current !== null ? triggerRefs.current[lastOpenedRef.current] : null;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      } else if (e.key === "Home") {
        e.preventDefault();
        jumpTo(0);
      } else if (e.key === "End") {
        e.preventDefault();
        jumpTo(total - 1);
      } else if (e.key === "Tab" && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])"
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
      returnTarget?.focus();
    };
  }, [isOpen, close, step, jumpTo, total]);

  if (!shots.length) return null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="grid gap-5 md:grid-cols-12">
        {shots.map((shot, i) => (
          <button
            key={shot.id}
            ref={(el) => {
              triggerRefs.current[i] = el;
            }}
            type="button"
            onClick={() => openAt(i)}
            aria-label={`Open screenshot ${i + 1} of ${total}: ${shot.title}`}
            className={`group flex flex-col overflow-hidden rounded-2xl border border-ink/15 bg-surface text-left transition-colors hover:border-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${spanClass(i, total)}`}
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-ink/10 bg-bg">
              <ShotPicture
                shot={shot}
                className="h-full w-full object-cover object-top transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.02]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-surface/90 px-2.5 py-1 text-xs font-semibold text-ink/85 shadow-sm backdrop-blur-sm transition-colors group-hover:border-accent/50 group-hover:text-accent"
              >
                <Maximize2 className="h-3 w-3" />
                View
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-5">
              <div>
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="font-mono font-semibold text-accent">{String(i + 1).padStart(2, "0")}</span>
                  <span aria-hidden="true" className="h-3 w-px bg-ink/15" />
                  <span className="font-mono uppercase tracking-wider text-muted">{shot.tag}</span>
                </div>
                <h3 className="mt-2 text-base font-bold tracking-tight group-hover:text-accent sm:text-lg">
                  {shot.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink/75">{shot.caption}</p>
              </div>
            </div>
          </button>
        ))}
      </div>

      {mounted
        ? createPortal(
            <AnimatePresence>
              {active && openIndex !== null ? (
                <motion.div
                  ref={dialogRef}
                  role="dialog"
                  aria-modal="true"
                  aria-roledescription="carousel"
                  aria-label="Knowledge Lock product screenshots"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: EASE }}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) close();
                  }}
                  className="fixed inset-0 z-50 flex flex-col justify-between bg-[#1c232e]/92 p-3 text-[#e0fbfc] backdrop-blur-md sm:p-6"
                >
                  {/* Top bar */}
                  <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
                    <div className="flex min-w-0 items-baseline gap-3">
                      <span className="shrink-0 font-mono text-xs font-semibold text-[#f28c73]">
                        {String(openIndex + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
                      </span>
                      <span aria-hidden="true" className="hidden h-3.5 w-px bg-[#e0fbfc]/20 sm:inline-block" />
                      <h2 className="truncate text-sm font-semibold sm:text-base">{active.title}</h2>
                    </div>
                    <button
                      ref={closeBtnRef}
                      type="button"
                      onClick={close}
                      aria-label="Close screenshots carousel"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#e0fbfc]/20 bg-[#293241]/80 px-3 py-1.5 text-xs font-semibold text-[#e0fbfc] transition hover:border-[#f28c73] hover:text-[#f28c73]"
                    >
                      <span className="hidden sm:inline">Close</span>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Main stage */}
                  <div
                    className="relative mx-auto my-3 flex min-h-0 w-full max-w-6xl flex-1 items-center justify-center gap-3 sm:my-4 sm:gap-5"
                    onClick={(e) => {
                      if (e.target === e.currentTarget) close();
                    }}
                    onTouchStart={(e) => {
                      touchStartX.current = e.touches[0]?.clientX ?? null;
                    }}
                    onTouchEnd={(e) => {
                      if (touchStartX.current === null) return;
                      const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
                      const delta = endX - touchStartX.current;
                      touchStartX.current = null;
                      if (Math.abs(delta) >= 48) {
                        step(delta < 0 ? 1 : -1);
                      }
                    }}
                  >
                    {total > 1 ? (
                      <button
                        type="button"
                        onClick={() => step(-1)}
                        aria-label="Previous screenshot"
                        className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e0fbfc]/20 bg-[#293241]/80 text-[#e0fbfc] transition hover:border-[#f28c73] hover:text-[#f28c73] sm:inline-flex"
                      >
                        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                      </button>
                    ) : null}

                    <div className="relative flex max-h-full min-h-0 flex-1 items-center justify-center overflow-hidden">
                      <AnimatePresence mode="wait" initial={false} custom={direction}>
                        <motion.figure
                          key={active.id}
                          custom={direction}
                          initial={{ opacity: 0, x: direction * 28 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: direction * -28 }}
                          transition={{ duration: 0.22, ease: EASE }}
                          className="flex max-h-full flex-col items-center"
                        >
                          <div className="overflow-hidden rounded-xl border border-[#e0fbfc]/15 bg-bg shadow-[0_24px_70px_rgba(10,14,20,0.55)]">
                            <ShotPicture
                              shot={active}
                              eager
                              className="block max-h-[62vh] w-auto max-w-full object-contain sm:max-h-[68vh]"
                            />
                          </div>
                        </motion.figure>
                      </AnimatePresence>
                    </div>

                    {total > 1 ? (
                      <button
                        type="button"
                        onClick={() => step(1)}
                        aria-label="Next screenshot"
                        className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e0fbfc]/20 bg-[#293241]/80 text-[#e0fbfc] transition hover:border-[#f28c73] hover:text-[#f28c73] sm:inline-flex"
                      >
                        <ChevronRight className="h-5 w-5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  {/* Caption, mobile arrows, and thumbnail filmstrip */}
                  <div className="mx-auto w-full max-w-4xl">
                    <div className="flex items-center justify-between gap-3 sm:justify-center">
                      {total > 1 ? (
                        <button
                          type="button"
                          onClick={() => step(-1)}
                          aria-label="Previous screenshot"
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e0fbfc]/20 bg-[#293241]/80 sm:hidden"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                      <p className="text-center text-xs leading-relaxed text-[#e0fbfc]/80 sm:text-sm">{active.caption}</p>
                      {total > 1 ? (
                        <button
                          type="button"
                          onClick={() => step(1)}
                          aria-label="Next screenshot"
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e0fbfc]/20 bg-[#293241]/80 sm:hidden"
                        >
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>

                    {total > 1 ? (
                      <div
                        role="tablist"
                        aria-label="Choose screenshot"
                        className="mt-3 flex items-center justify-center gap-2 overflow-x-auto pb-1"
                      >
                        {shots.map((s, i) => {
                          const isCurrent = i === openIndex;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              role="tab"
                              aria-selected={isCurrent}
                              aria-label={`${i + 1}. ${s.title}`}
                              onClick={() => jumpTo(i)}
                              className={`relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border bg-bg transition sm:h-14 sm:w-24 ${
                                isCurrent
                                  ? "border-[#f28c73] ring-2 ring-[#f28c73]/50"
                                  : "border-[#e0fbfc]/15 opacity-55 hover:opacity-90"
                              }`}
                            >
                              <ShotPicture shot={s} className="h-full w-full object-cover object-top" />
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}
    </MotionConfig>
  );
}
