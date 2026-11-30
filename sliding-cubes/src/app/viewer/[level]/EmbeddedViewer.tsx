"use client";

import dynamic from "next/dynamic";
import type { Level3D } from "@/game/levels";

const Playground = dynamic(() => import("@/components/Playground").then((module) => module.Playground), {
	ssr: false,
	loading: () => <p role="status" className="p-3 text-sm text-zinc-500">Loading 3D view…</p>,
});

export function EmbeddedViewer({ level }: { level: Level3D }) {
	return <Playground key={level.id} embeddedLevel={level} />;
}
