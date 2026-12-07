"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { type Box, type Cell, Configuration, type Move, applyMove, checkMove, rules2D, rules3D } from "@/engine";
import { Board2D } from "@/components/Board2D";
import { MoveRecorder } from "@/solvers/common";
import { levels2D, toConfiguration } from "@/game/levels";
import { relocateChain, solve2D } from "@/solvers/dumitrescuPach";
import { compact3D, firstCompactionOperation } from "@/solvers/peters";
import type { ColorGroup } from "./MoveScene";
import { type OperationDemoName, operationDemo } from "./operationDemos";

// Three.js needs the browser, so the scenes are never prerendered.
const MoveScene = dynamic(() => import("./MoveScene"), {
	ssr: false,
	loading: () => <div className="h-64 w-full rounded-md bg-zinc-50 dark:bg-zinc-900" />,
});

interface Case {
	start: Cell[];
	moves: Move[];
	box?: Box;
	groups: ColorGroup[];
	/** What the moves are, for the counter. */
	operation: string;
	stepMs: number;
}

const AMBER = "#fcd34d";
const RED = "#f43f5e";

/** The first operation the solver performs from `start`: the one that resolves the stuck state. */
function firstOperation(start: Cell[], box?: Box): { moves: Move[]; name: string } {
	return firstCompactionOperation(new Configuration(start), box);
}

const CASES: Record<string, () => Case> = {
	pinned() {
		const start: Cell[] = [[0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 2, 1], [1, 2, 1], [2, 0, 0], [2, 1, 0], [2, 2, 0], [2, 2, 1], [3, 0, 0], [4, 0, 0]];
		const { moves, name } = firstOperation(start);
		return {
			start, moves, box: new Configuration(start).boundingBox(), operation: name, stepMs: 700,
			groups: [{ cells: [[2, 2, 0]], color: RED }, { cells: [[2, 0, 0], [2, 1, 0], [3, 0, 0], [4, 0, 0]], color: AMBER }],
		};
	},
	gather() {
		const start: Cell[] = [[0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 2, 1], [0, 2, 2], [1, 2, 2], [2, 0, 0], [2, 2, 2], [3, 0, 0],
			[3, 2, 1], [3, 2, 2], [4, 0, 0], [4, 1, 0], [4, 2, 0], [4, 2, 1], [5, 0, 0]];
		const box: Box = { min: [0, 0, 0], max: [6, 2, 2] };
		const { moves, name } = firstOperation(start, box);
		return {
			start, moves, box, operation: name, stepMs: 550,
			groups: [{ cells: [[4, 2, 0]], color: RED }, { cells: [[2, 0, 0], [3, 0, 0], [4, 0, 0], [5, 0, 0], [4, 1, 0]], color: AMBER }],
		};
	},
	thin() {
		const start: Cell[] = [[0, 0, 0], [2, 0, 8]];
		for (let z = 0; z <= 8; z++) start.push([1, 0, z], [3, 0, z]);
		const { moves, name } = firstOperation(start);
		const leg: Cell[] = Array.from({ length: 9 }, (_, z): Cell => [3, 0, z]);
		return { start, moves, box: new Configuration(start).boundingBox(), operation: name, stepMs: 260, groups: [{ cells: leg, color: AMBER }] };
	},
	chain() {
		const start: Cell[] = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]];
		const recorder = new MoveRecorder(new Configuration(start), rules2D);
		relocateChain(recorder, { x: 0, y: 0, length: 4 }, { x: 1, y: 1, length: 4 });
		return {
			start, moves: recorder.output().moves, operation: "relocate chain (one row up, one column right)", stepMs: 450,
			groups: [{ cells: start, color: AMBER }],
		};
	},
};

export function CaseAnimation({ name, caption }: { name: keyof typeof CASES; caption: ReactNode }) {
	const data = useMemo(() => {
		try {
			return CASES[name]();
		} catch (e) {
			return e as Error;
		}
	}, [name]);
	return (
		<figure className="my-2 flex flex-col gap-2">
			{data instanceof Error ? (
				<p className="text-sm text-rose-600">The solver failed on this case: {data.message}</p>
			) : (
				<MovePlayer {...data} flat={name === "chain"} />
			)}
			<figcaption className="text-sm text-zinc-500">{caption}</figcaption>
		</figure>
	);
}

export function OperationAnimation({ name, label, embedded = false }: { name: OperationDemoName; label?: string; embedded?: boolean }) {
	const data = useMemo(() => {
		try {
			return operationDemo(name);
		} catch (error) {
			return error instanceof Error ? error : new Error(String(error));
		}
	}, [name]);
	if (data instanceof Error) return <p className="mt-2 text-sm text-rose-600">{data.message}</p>;
	const groups: ColorGroup[] = [
		...(data.pin ? [{ cells: [data.pin], color: RED }] : []),
		{ cells: data.highlight, color: AMBER },
	];
	if (embedded) {
		const topDown = name === "j";
		// The cubes above the floor would hide the pinned cube from overhead.
		const start = topDown ? data.start.filter(([, , z]) => z === 0) : data.start;
		return <MoveScene {...data} start={start} groups={groups} stepMs={operationStepMs(data.moves)} fill topDown={topDown} />;
	}
	return <MovePlayer {...data} groups={groups} label={label}
		caption={`${data.name} · Amber marks the relevant cubes at the start. Purple marks the moving cube. Drag to rotate.`} />;
}

const operationStepMs = (moves: Move[]) => moves.length > 20 ? 280 : 850;

export function TenCubeCompactionAnimation() {
	const demo = useMemo(() => {
		const start: Cell[] = [
			[1, 0, 0], [2, 0, 0], [0, 1, 0], [0, 2, 0], [1, 2, 0], [2, 2, 0],
			[1, 0, 1], [1, 1, 1], [2, 1, 1], [2, 2, 1],
		];
		const config = new Configuration(start);
		const box = config.boundingBox();
		const { moves, stopped } = compact3D(config, box, true);
		if (stopped) throw new Error(stopped);
		return { start, moves, box };
	}, []);

	return <MoveScene {...demo} stepMs={550} fill />;
}

function MovePlayer({ start, moves, box, groups, label, caption, flat = false, stepMs = operationStepMs(moves) }: {
	start: Cell[]; moves: Move[]; box?: Box; groups: ColorGroup[]; label?: string; caption?: string; flat?: boolean; stepMs?: number;
}) {
	return (
		<div className="mt-2 flex flex-col gap-2">
			{label && <h5 className="text-sm font-medium">{label}</h5>}
			{flat
				? <SquarePlayback start={start} moves={moves} stepMs={stepMs} />
				: <MoveScene start={start} moves={moves} box={box} groups={groups} stepMs={stepMs} />}
			{caption && <p className="text-xs text-zinc-500">{caption}</p>}
		</div>
	);
}

interface PlaybackStage {
	start: number;
	label: string;
}

export function ChainPrincipleAnimation() {
	const demo = useMemo(() => {
		const level = levels2D.find(({ id }) => id === "ring")!;
		const start = toConfiguration(level.start);
		const { moves, phases } = solve2D(start, toConfiguration(level.target));
		const translate = phases.find(({ name }) => name === "Relocate chain");
		const rebuild = phases.find(({ name }) => name.startsWith("Chain → target"));
		const stages: PlaybackStage[] = [{ start: 0, label: "Grow the horizontal chain" }];
		if (translate) stages.push({ start: translate.start, label: "Shift the chain into position" });
		if (rebuild) stages.push({ start: rebuild.start, label: "Rebuild the target shape" });
		stages.push({ start: moves.length, label: "Target reached" });
		return { start: start.toArray(), moves, stages };
	}, []);

	return <SquarePlayback {...demo} stepMs={160} pauseMs={950} fill />;
}

function SquarePlayback({ start, moves, stepMs, pauseMs = 1600, fill = false, stages }: {
	start: Cell[]; moves: Move[]; stepMs: number; pauseMs?: number; fill?: boolean; stages?: PlaybackStage[];
}) {
	const frames = useMemo(() => {
		const config = new Configuration(start);
		return [config.clone(), ...moves.map((move) => {
			applyMove(config, move);
			return config.clone();
		})];
	}, [start, moves]);
	// Keep the full route in view while the chain grows and shifts.
	const framing = useMemo(() => stages
		? new Configuration([...start, ...moves.map(({ to }) => to)])
		: frames[0], [start, moves, stages, frames]);
	const [step, setStep] = useState(0);
	const stage = stages?.findLast(({ start }) => start <= step);
	useEffect(() => {
		if (moves.length === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const pause = step === moves.length || stages?.some(({ start }) => start === step);
		const delay = pause ? pauseMs : stepMs;
		const timer = window.setTimeout(() => setStep((step + 1) % frames.length), delay);
		return () => window.clearTimeout(timer);
	}, [step, frames.length, moves.length, stepMs, pauseMs, stages]);

	return (
		<div className={`flex w-full flex-col overflow-hidden ${fill ? "h-full" : "h-64 rounded-md"}`}>
			{stage && <p className="shrink-0 pt-3 text-center text-xl font-semibold">{stage.label}</p>}
			<div className="min-h-0 flex-1">
				<Board2D showAxes config={frames[step]} start={framing} target={frames[frames.length - 1]}
					selected={null} destinations={[]} feedback={null}
					lastStep={step > 0 ? { move: moves[step - 1], id: step, maxDurationMs: stepMs } : null} />
			</div>
		</div>
	);
}

const primitives = [
	{ id: "slide", label: "Slide", support: [[0, 0, 0], [1, 0, 0]], move: { from: [0, 1, 0], to: [1, 1, 0] } },
	{ id: "convex", label: "Convex transition", support: [[0, 0, 0]], move: { from: [0, 1, 0], to: [1, 0, 0] } },
] satisfies { id: "slide" | "convex"; label: string; support: Cell[]; move: Move }[];

function primitiveData({ support, move }: (typeof primitives)[number], flat: boolean) {
	const project = ([x, y, z]: Cell): Cell => flat ? [x, y, z] : [x, z, y];
	const start = [...support.map(project), project(move.from)];
	const mapped = { from: project(move.from), to: project(move.to) };
	const box: Box = { min: [0, 0, 0], max: [1, 0, 1] };
	const legality = checkMove(new Configuration(start), mapped, flat ? rules2D : rules3D(box));
	if (!legality.legal) throw new Error(legality.message);
	return { start, moves: [mapped], groups: [{ cells: [mapped.from], color: AMBER }], box };
}

export function PrimitiveAnimation({ name, flat = false }: { name: "slide" | "convex"; flat?: boolean }) {
	const primitive = primitives.find(({ id }) => id === name)!;
	const data = primitiveData(primitive, flat);
	return flat
		? <SquarePlayback {...data} stepMs={850} fill />
		: <MoveScene {...data} stepMs={850} fill />;
}

export function TransitionAnimations() {
	return (
		<figure className="my-2 flex flex-col gap-3">
			{([true, false] as const).map((flat) => (
				<section key={String(flat)} aria-label={flat ? "2D move animations" : "3D move animations"}>
					<h3 className="font-semibold">{flat ? "2D square moves" : "3D cube moves"}</h3>
					<div className="grid gap-4 sm:grid-cols-2">
						{primitives.map((primitive) => {
							const { box, ...data } = primitiveData(primitive, flat);
							return <MovePlayer key={primitive.id} {...data} label={primitive.label} flat={flat} box={flat ? undefined : box} />;
						})}
					</div>
				</section>
			))}
			<figcaption className="text-sm text-zinc-500">
				Figure 1. A slide follows two supports. A convex transition uses one pivot and passes
				through the empty corner. In 2D, the dashed outline marks the destination.
			</figcaption>
		</figure>
	);
}
