"use client";

import { Board2D } from "@/components/Board2D";
import { type Level2D, toConfiguration } from "@/game/levels";

export function EmbeddedSquareGoal({ level }: { level: Level2D }) {
	const start = toConfiguration(level.start);
	const target = toConfiguration(level.target);

	return (
		<main aria-label={level.name} className="grid h-dvh grid-cols-2 gap-4 p-3">
			{[
				{ label: "Start configuration", config: start },
				{ label: "Target configuration", config: target },
			].map(({ label, config }) => (
				<figure key={label} className="flex min-h-0 min-w-0 flex-col items-center">
					<figcaption className="shrink-0 text-xl font-semibold">{label}</figcaption>
					<div className="min-h-0 w-full flex-1">
						<Board2D config={config} start={start} target={target} selected={null}
							destinations={[]} feedback={null} lastStep={null} />
					</div>
				</figure>
			))}
		</main>
	);
}
