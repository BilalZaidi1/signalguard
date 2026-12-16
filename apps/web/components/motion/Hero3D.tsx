"use client";

import dynamic from "next/dynamic";
import { HeroShapes } from "@/components/dashboard/ui";

/** Loads the WebGL scene only in the browser; the SVG shapes show until it is ready. */
const HeroScene = dynamic(() => import("@/components/three/HeroScene"), {
  ssr: false,
  loading: () => <HeroShapes className="h-full w-full opacity-90" />,
});

export function Hero3D({ className = "" }: { className?: string }) {
  return <HeroScene className={className} />;
}
