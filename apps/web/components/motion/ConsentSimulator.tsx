"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { Ban, Check, CheckCheck, EyeOff, MousePointer2, ShieldAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type StateKey = "pre" | "reject" | "accept";
type Outcome = "leak" | "blocked" | "fired" | "ping";

const STATES: { key: StateKey; label: string; color: string; ring: string; icon: typeof EyeOff; caption: string }[] = [
  { key: "pre", label: "Pre-Consent", color: "bg-mustard", ring: "ring-mustard", icon: EyeOff, caption: "The banner is showing and nobody has clicked yet." },
  { key: "reject", label: "Reject All", color: "bg-sky", ring: "ring-sky", icon: Ban, caption: "We click Reject. Ad pixels must stay silent." },
  { key: "accept", label: "Accept All", color: "bg-violet", ring: "ring-violet", icon: CheckCheck, caption: "We click Accept. Every tag should fire once, with value and currency." },
];

/** What this example store sends in each state (a typical misconfigured shop). */
const VENDORS: { name: string; tag: string; outcome: Record<StateKey, Outcome>; detail: Record<StateKey, string> }[] = [
  {
    name: "Google Analytics 4",
    tag: "G-8F2K…",
    outcome: { pre: "ping", reject: "ping", accept: "fired" },
    detail: { pre: "Cookieless ping · gcs=G100", reject: "Cookieless ping · gcs=G100", accept: "page_view · gcs=G111" },
  },
  {
    name: "Google Ads",
    tag: "AW-93924…",
    outcome: { pre: "leak", reject: "blocked", accept: "fired" },
    detail: { pre: "Remarketing ping before consent", reject: "No request", accept: "conversion · value 49.00 EUR" },
  },
  {
    name: "Meta Pixel",
    tag: "6835504…",
    outcome: { pre: "leak", reject: "leak", accept: "fired" },
    detail: { pre: "PageView before consent", reject: "PageView after Reject All", accept: "PageView · event_id e5e9…" },
  },
  {
    name: "TikTok Pixel",
    tag: "C8PM4U…",
    outcome: { pre: "blocked", reject: "blocked", accept: "fired" },
    detail: { pre: "No request", reject: "No request", accept: "Pageview · fired once" },
  },
];

const CHIP: Record<Outcome, { label: string; cls: string }> = {
  leak: { label: "Leak", cls: "bg-status-critical-bg text-status-critical" },
  blocked: { label: "Blocked", cls: "bg-subtle text-ink-secondary" },
  fired: { label: "Fired", cls: "bg-status-healthy-bg text-status-healthy" },
  ping: { label: "Allowed ping", cls: "bg-sage-soft text-forest" },
};

const PACKET_COLOR: Record<Outcome, string> = { leak: "bg-coral", fired: "bg-forest", ping: "bg-sage", blocked: "bg-transparent" };

export function ConsentSimulator({ heading = true }: { heading?: boolean } = {}) {
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, { margin: "-80px" });
  const [active, setActive] = useState<StateKey>("pre");
  const [auto, setAuto] = useState(true);
  const [tick, setTick] = useState(0); // restarts the packet animation

  useEffect(() => {
    if (!auto || !inView || reduced) return;
    const id = setInterval(() => {
      setActive((a) => (a === "pre" ? "reject" : a === "reject" ? "accept" : "pre"));
      setTick((t) => t + 1);
    }, 4200);
    return () => clearInterval(id);
  }, [auto, inView, reduced]);

  const meta = STATES.find((s) => s.key === active)!;
  const leaks = VENDORS.filter((v) => v.outcome[active] === "leak").length;

  return (
    <div ref={box} className="rounded-[28px] bg-surface p-4 shadow-[0_30px_80px_-40px_rgb(0_0_0/0.35)] sm:p-6">
      <div className={`flex flex-wrap items-end gap-4 ${heading ? "justify-between" : "justify-center"}`}>
        {heading && (
          <div>
            <p className="text-[14px] text-ink-secondary">Interactive demo · example store</p>
            <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] sm:text-[32px]">Watch a 3-state audit run</h2>
          </div>
        )}
        <div role="tablist" aria-label="Consent state" className="flex gap-1.5 rounded-full bg-well p-1.5">
          {STATES.map((s) => (
            <button
              key={s.key}
              role="tab"
              aria-selected={active === s.key}
              onClick={() => {
                setActive(s.key);
                setAuto(false);
                setTick((t) => t + 1);
              }}
              className={`relative rounded-full px-4 py-2 text-[14px] font-medium transition-colors ${active === s.key ? "text-white" : "text-ink-secondary hover:text-ink-primary"}`}
            >
              {active === s.key && (
                <motion.span layoutId="sim-pill" className={`absolute inset-0 rounded-full ${s.color}`} transition={{ type: "spring", stiffness: 380, damping: 30 }} />
              )}
              <span className="relative">{s.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Mock browser */}
        <div className="relative overflow-hidden rounded-[22px] bg-well p-3">
          <div className="flex items-center gap-1.5 px-1 pb-3">
            <span className="h-3 w-3 rounded-full bg-coral/80" />
            <span className="h-3 w-3 rounded-full bg-mustard/80" />
            <span className="h-3 w-3 rounded-full bg-sage" />
            <span className="ml-3 flex-1 truncate rounded-full bg-surface px-3 py-1 font-mono text-[12px] text-ink-tertiary">https://example-store.com</span>
          </div>
          <div className="relative h-[300px] overflow-hidden rounded-[16px] bg-surface p-4">
            <div className="flex gap-3">
              <div className="h-24 w-24 shrink-0 rounded-[14px] bg-gradient-to-br from-[#ffd1ea] to-[#f06fb3]" />
              <div className="flex-1 space-y-2 pt-1">
                <div className="h-3 w-3/4 rounded-full bg-subtle" />
                <div className="h-3 w-1/2 rounded-full bg-subtle" />
                <div className="h-3 w-2/3 rounded-full bg-subtle" />
                <div className="mt-3 inline-flex rounded-full bg-forest px-3 py-1.5 text-[12px] text-white">Add to cart</div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => <div key={i} className="h-16 rounded-[12px] bg-subtle" />)}
            </div>

            {/* Cookie banner */}
            <AnimatePresence>
              {(active === "pre" || !reduced) && (
                <motion.div
                  key={`banner-${active}-${tick}`}
                  initial={{ y: 0, opacity: 1 }}
                  animate={active === "pre" ? { y: 0, opacity: 1 } : { y: 140, opacity: 0, transition: { delay: 1.1, duration: 0.45 } }}
                  className="absolute inset-x-3 bottom-3 rounded-[16px] bg-ink-primary p-3.5 text-white shadow-xl"
                >
                  <p className="text-[13px] font-semibold">We use cookies</p>
                  <p className="mt-0.5 text-[12px] text-white/70">Choose whether this store may use analytics and ads.</p>
                  <div className="mt-3 flex gap-2">
                    <span className={`rounded-full px-3 py-1.5 text-[12px] font-medium ${active === "reject" ? "bg-sky text-white" : "bg-white/15"}`}>Reject all</span>
                    <span className={`rounded-full px-3 py-1.5 text-[12px] font-medium ${active === "accept" ? "bg-violet text-white" : "bg-white text-ink-primary"}`}>Accept all</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Animated cursor clicking the right button */}
            {active !== "pre" && !reduced && (
              <motion.div
                key={`cursor-${active}-${tick}`}
                className="absolute z-10 text-ink-primary drop-shadow"
                initial={{ left: "70%", top: "20%", opacity: 0 }}
                animate={{
                  left: active === "reject" ? ["70%", "16%", "16%"] : ["70%", "40%", "40%"],
                  top: ["20%", "86%", "86%"],
                  opacity: [0, 1, 0],
                  scale: [1, 1, 0.8],
                }}
                transition={{ duration: 1.4, times: [0, 0.6, 1], ease: "easeInOut" }}
              >
                <MousePointer2 className="h-6 w-6 fill-white" />
              </motion.div>
            )}
          </div>
        </div>

        {/* Network panel */}
        <div className="flex flex-col rounded-[22px] bg-well p-3">
          <div className={`flex items-center gap-3 rounded-[16px] p-4 text-white ${meta.color}`}>
            <meta.icon className="h-5 w-5" />
            <div className="min-w-0">
              <p className="text-[16px] font-semibold">{meta.label}</p>
              <p className="text-[13px] text-white/85">{meta.caption}</p>
            </div>
          </div>
          <ul className="mt-3 space-y-2">
            {VENDORS.map((v, i) => {
              const o = v.outcome[active];
              return (
                <li key={v.name} className="relative overflow-hidden rounded-[16px] bg-surface px-4 py-3">
                  {o !== "blocked" && !reduced && (
                    <motion.span
                      key={`pkt-${active}-${tick}-${i}`}
                      className={`absolute top-1/2 left-0 h-2.5 w-2.5 -translate-y-1/2 rounded-full ${PACKET_COLOR[o]}`}
                      initial={{ left: "0%", opacity: 0 }}
                      animate={{ left: ["0%", "100%"], opacity: [0, 1, 0] }}
                      transition={{ duration: 0.9, delay: 0.25 + i * 0.12 + (active === "pre" ? 0 : 1.1), ease: "easeOut" }}
                    />
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold">
                        {v.name} <span className="font-mono text-[12px] font-normal text-ink-tertiary">{v.tag}</span>
                      </p>
                      <AnimatePresence mode="wait">
                        <motion.p
                          key={`${active}-${i}`}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.25 }}
                          className="truncate text-[12px] text-ink-tertiary"
                        >
                          {v.detail[active]}
                        </motion.p>
                      </AnimatePresence>
                    </div>
                    <AnimatePresence mode="wait">
                      <motion.span
                        key={`${active}-${o}-${i}`}
                        initial={{ scale: 0.6, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.6, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 500, damping: 24, delay: 0.3 + i * 0.12 + (active === "pre" ? 0 : 1.1) }}
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${CHIP[o].cls}`}
                      >
                        {CHIP[o].label}
                      </motion.span>
                    </AnimatePresence>
                  </div>
                </li>
              );
            })}
          </ul>
          <AnimatePresence mode="wait">
            <motion.div
              key={`verdict-${active}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { delay: active === "pre" ? 0.9 : 1.9 } }}
              exit={{ opacity: 0 }}
              className={`mt-3 flex items-center gap-2 rounded-full px-4 py-2.5 text-[14px] font-semibold ${leaks ? "bg-status-critical-bg text-status-critical" : "bg-status-healthy-bg text-status-healthy"}`}
            >
              {leaks ? <ShieldAlert className="h-4 w-4" /> : <Check className="h-4 w-4" />}
              {leaks ? `${leaks} leak${leaks === 1 ? "" : "s"} found in ${meta.label}` : active === "accept" ? "Every tag fired once, with value and currency" : "No leaks in this state"}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
