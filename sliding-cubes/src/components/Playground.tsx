"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { type Cell, Configuration, checkMove, compactedInBox, isConnected, legalMovesFrom, localDestinations } from "@/engine";
import { type Feedback, formatMoves, gameReducer, initGame, moduleNoun, parseMoves } from "@/game/gameState";
import { generateLevel2D, generateLevel3D } from "@/game/generator";
import { type Level, type Level3D, levelToJson, levels2D, levels3D, parseLevel } from "@/game/levels";
import { lessons } from "@/game/tutorial";
import type { Move } from "@/engine";
import type { Phase } from "@/solvers";
import { shortestSolution } from "@/solvers/bfs";
import { Board2D } from "./Board2D";
import type { EditTool } from "./SandboxEditor3D";
import { useSolver } from "./useSolver";

// Three.js needs the browser, so the 3D board is never prerendered.
const Board3D = dynamic(() => import("./Board3D"), {
	ssr: false,
	loading: () => <p className="text-sm text-zinc-500">Loading 3D view…</p>,
});

const SandboxEditor3D = dynamic(() => import("./SandboxEditor3D"), {
	ssr: false,
	loading: () => <p className="text-sm text-zinc-500">Loading 3D editor…</p>,
});

const PLAY_INTERVAL_MS = 450;

/** The solver plans in the browser; beyond this many cubes it can take a while. */
const SANDBOX_MAX_CUBES = 40;
const SANDBOX_START: Cell[] = [[0, 0, 0], [0, 0, 1], [0, 0, 2], [1, 0, 2]];

type Sandbox = { cells: Cell[]; editing: boolean; tool: EditTool; message: string | null };

const button =
	"rounded-md border border-zinc-300 px-2.5 py-1 text-sm hover:bg-zinc-100 disabled:opacity-40 disabled:hover:bg-transparent dark:border-zinc-700 dark:hover:bg-zinc-800";

const feedbackStyle: Record<Feedback["tone"], string> = {
	error: "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100",
	info: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100",
	success: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100",
};

const levelsByMode = { "2d": levels2D, "3d": levels3D } as const;

/** Up to this many modules, brute-force search finds a shortest solution quickly. */
const BFS_LIMIT = { "2d": 7, "3d": 6 } as const;

const SOLVER_NAMES = { "2d": "Dumitrescu–Pach", "3d": "Peters et al." } as const;

type SolverRun =
	| { status: "idle" }
	| { status: "running" }
	| { status: "done"; moves: Move[]; phases: Phase[]; ms: number; stopped?: string }
	| { status: "error"; message: string };

/** Debug viewer for both modes: play by clicking, or load a move list and step through it. */
export function Playground({ embeddedLevel }: { embeddedLevel?: Level3D }) {
	const [state, dispatch] = useReducer(gameReducer, embeddedLevel ?? levels2D[0], initGame);
	const [movesText, setMovesText] = useState("");
	const [textError, setTextError] = useState<string | null>(null);
	const [playing, setPlaying] = useState(false);
	const [solverRun, setSolverRun] = useState<SolverRun>({ status: "idle" });
	const { solve, hint, cancel } = useSolver();
	// The tutorial lesson being shown, or null outside the tutorial.
	const [lessonIndex, setLessonIndex] = useState<number | null>(null);
	const lesson = lessonIndex === null ? null : lessons[lessonIndex];
	const [hinting, setHinting] = useState(false);
	// The 3D sandbox: null outside it, otherwise the shape being built.
	const [sandbox, setSandbox] = useState<Sandbox | null>(null);

	const { config, moves, cursor, selected, rules, level } = state;
	const stateRef = useRef(state);
	useEffect(() => {
		stateRef.current = state;
	});
	const mode = level.mode;
	const noun = moduleNoun(state);
	const isPlaying = playing && cursor < moves.length;

	const destinations = useMemo(() => (selected ? legalMovesFrom(config, selected, rules) : []), [config, selected, rules]);
	// In 3D, illegal local destinations are shown too: empty cells are hard to click otherwise.
	const candidates = useMemo(
		() =>
			selected
				? localDestinations(selected, rules)
						.filter((to) => !config.has(to))
						.map((to) => ({ to, check: checkMove(config, { from: selected, to }, rules) }))
				: [],
		[config, selected, rules],
	);

	useEffect(() => {
		if (!isPlaying) return;
		const id = setInterval(() => dispatch({ type: "redo" }), PLAY_INTERVAL_MS);
		return () => clearInterval(id);
	}, [isPlaying]);

	useEffect(() => {
		function onKey(e: KeyboardEvent) {
			if (e.target instanceof HTMLElement && e.target.closest("textarea, select, input")) return;
			if (e.key === "ArrowLeft") dispatch({ type: "undo" });
			else if (e.key === "ArrowRight") dispatch({ type: "redo" });
			else if (e.key === "Escape") dispatch({ type: "deselect" });
			else return;
			e.preventDefault();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	function loadLevel(next: Level) {
		cancel();
		setSolverRun({ status: "idle" });
		dispatch({ type: "load-level", level: next });
		setMovesText("");
		setTextError(null);
		setPlaying(false);
	}

	function openLesson(index: number) {
		setLessonIndex(index);
		loadLevel(lessons[index].level);
	}

	function loadMoves() {
		try {
			dispatch({ type: "load-moves", moves: parseMoves(movesText) });
			setTextError(null);
		} catch (e) {
			setTextError(e instanceof Error ? e.message : String(e));
		}
		setPlaying(false);
	}

	function loadSolution(moves: Move[]) {
		setMovesText(formatMoves(moves, mode));
		setTextError(null);
		dispatch({ type: "load-moves", moves });
		setPlaying(false);
	}

	async function runPaperSolver(forLevel: Level = level, withoutFallbacks = false) {
		setSolverRun({ status: "running" });
		const response = await solve(forLevel, withoutFallbacks);
		// Ignore results for a level the player has since left.
		if (forLevel !== stateRef.current.level) return;
		if (!response.ok || response.kind !== "solve") {
			setSolverRun({ status: "error", message: response.ok ? "Unexpected solver response." : response.error });
			return;
		}
		setSolverRun({ status: "done", moves: response.output.moves, phases: response.output.phases, ms: response.ms, stopped: response.output.stopped });
		loadSolution(response.output.moves);
	}

	async function requestHint() {
		const asked = state.config;
		setPlaying(false);
		setHinting(true);
		const response = await hint(level, [...asked]);
		setHinting(false);
		// Ignore the answer if the board changed while the hint was being computed.
		if (stateRef.current.config !== asked) return;
		if (!response.ok || response.kind !== "hint") {
			const why = mode === "3d" ? " Compacting from here inside the original box failed; try undoing a few moves." : "";
			dispatch({ type: "show-hint", move: null, message: `No hint available from this position.${why}` });
			return;
		}
		const { move, remaining, source } = response.hint;
		if (!move) {
			dispatch({ type: "show-hint", move: null, message: "The level is already solved." });
			return;
		}
		const count = `${remaining} move${remaining === 1 ? "" : "s"}`;
		const how = source === "shortest" ? `The shortest way from here takes ${count}.` : `The paper's solver finishes from here in ${count}.`;
		dispatch({ type: "show-hint", move, message: `Hint: move the selected ${noun} to the marked cell. ${how}` });
	}

	/** The level's stored solution, a shortest one for small levels, or else the paper solver's. */
	function showSolution() {
		const solution =
			level.solution ?? (state.start.size <= BFS_LIMIT[mode] ? shortestSolution(state.start, state.goal, rules) : null);
		if (solution) loadSolution(solution);
		else void runPaperSolver();
	}

	function openSandbox(cells: Cell[]) {
		cancel();
		setLessonIndex(null);
		setPlaying(false);
		setSolverRun({ status: "idle" });
		setSandbox({ cells, editing: true, tool: "add", message: null });
	}

	function editSandbox(change: Partial<Sandbox>) {
		setSandbox((sb) => (sb ? { ...sb, message: null, ...change } : sb));
	}

	function addCube(cell: Cell) {
		if (!sandbox) return;
		if (sandbox.cells.length >= SANDBOX_MAX_CUBES) {
			editSandbox({ message: `The sandbox holds at most ${SANDBOX_MAX_CUBES} cubes.` });
			return;
		}
		editSandbox({ cells: [...sandbox.cells, cell] });
	}

	function removeCube(cell: Cell) {
		if (!sandbox) return;
		if (sandbox.cells.length === 1) {
			editSandbox({ message: "Keep at least one cube." });
			return;
		}
		if (!isConnected(new Configuration(sandbox.cells), cell)) {
			editSandbox({ message: "That cube holds the shape together; removing it would split the shape." });
			return;
		}
		editSandbox({ cells: sandbox.cells.filter((c) => c[0] !== cell[0] || c[1] !== cell[1] || c[2] !== cell[2]) });
	}

	/** Turns the shape into a level, with the box as its bounding box, and runs the paper's solver on it. */
	function solveSandbox() {
		if (!sandbox) return;
		const config = new Configuration(sandbox.cells);
		const box = config.boundingBox();
		if (compactedInBox(box).isReached(config)) {
			editSandbox({ message: "This shape is already compact. Add cubes away from the corner of its box." });
			return;
		}
		const start = sandbox.cells.map((c): [number, number, number] => [c[0] - box.min[0], c[1] - box.min[1], c[2] - box.min[2]]);
		const next: Level3D = {
			mode: "3d",
			id: `sandbox-${start.map((c) => c.join(",")).sort().join(";")}`,
			name: "Your shape",
			description: `${start.length} cubes you built in the sandbox.`,
			start,
		};
		setSandbox({ ...sandbox, editing: false, message: null });
		loadLevel(next);
		void runPaperSolver(next);
	}

	function onCellClick(cell: Cell) {
		setPlaying(false);
		dispatch({ type: "click", cell });
	}

	const board3D = state.box && (
		<Board3D
			// Remount per level, so the camera frames the new box.
			key={level.id}
			fieldOfView={embeddedLevel?.id === "zipper-thin-bridge" ? 33 : undefined}
			config={config}
			box={state.box}
			selected={selected}
			candidates={candidates}
			feedback={state.feedback}
			lastStep={state.lastStep}
			hint={state.hint}
			focus={lesson?.focus}
			onCellClick={onCellClick}
			onDeselect={() => dispatch({ type: "deselect" })}
		/>
	);

	if (embeddedLevel) {
		return (
			<main aria-label={level.name} className="flex h-dvh min-h-0 flex-col overflow-hidden">
				<div className="relative min-h-0 flex-1">{board3D}</div>
				<div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
					<button type="button" className={button} disabled={cursor === 0} onClick={() => dispatch({ type: "undo" })}>
						Undo
					</button>
					<button type="button" className={button} disabled={cursor === moves.length} onClick={() => dispatch({ type: "redo" })}>
						Redo
					</button>
					<button type="button" className={button} onClick={() => dispatch({ type: "restart" })}>
						Reset
					</button>
					<span role="status" className={state.feedback?.tone === "error" ? "text-rose-600 dark:text-rose-400" : "text-zinc-500"}>
						{state.feedback?.message ?? "Drag to rotate. Scroll to zoom. Click a cube to see its moves."}
					</span>
				</div>
			</main>
		);
	}

	const levels: readonly Level[] = levelsByMode[mode];

	return (
		<div className="flex min-h-screen flex-col lg:h-screen lg:flex-row">
			<main className="flex h-[60vh] flex-1 items-center justify-center p-4 lg:h-auto">
				{sandbox?.editing ? (
					<SandboxEditor3D
						cells={sandbox.cells}
						tool={sandbox.tool}
						onAdd={addCube}
						onRemove={removeCube}
					/>
				) : mode === "2d" ? (
					<Board2D
						config={config}
						start={state.start}
						target={state.target!}
						selected={selected}
						destinations={destinations}
						feedback={state.feedback}
						lastStep={state.lastStep}
						hint={state.hint}
						focus={lesson?.focus}
						onCellClick={onCellClick}
					/>
				) : (
					board3D
				)}
			</main>

			<aside className="flex w-full flex-col gap-5 overflow-y-auto border-zinc-200 p-5 lg:w-96 lg:border-l dark:border-zinc-800">
				<header className="flex flex-col gap-2">
					<div className="flex items-baseline justify-between gap-2">
						<h1 className="text-lg font-semibold">Sliding cubes and squares</h1>
						<Link href="/report" className="text-sm text-sky-700 hover:underline dark:text-sky-400">
							Report
						</Link>
					</div>
					<div className="flex flex-wrap gap-1.5" role="tablist">
						{(["tutorial", "2d", "3d", "sandbox"] as const).map((tab) => {
							const active =
								tab === "tutorial" ? lesson !== null : tab === "sandbox" ? sandbox !== null : lesson === null && sandbox === null && mode === tab;
							return (
								<button
									key={tab}
									role="tab"
									aria-selected={active}
									className={`${button} ${active ? "bg-zinc-900 text-white hover:bg-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-100" : ""}`}
									onClick={() => {
										if (active) return;
										if (tab === "sandbox") return openSandbox(SANDBOX_START);
										setSandbox(null);
										if (tab === "tutorial") openLesson(0);
										else {
											setLessonIndex(null);
											loadLevel(levelsByMode[tab][0]);
										}
									}}
								>
									{tab === "tutorial" ? "Tutorial" : tab === "2d" ? "2D squares" : tab === "3d" ? "3D cubes" : "3D sandbox"}
								</button>
							);
						})}
					</div>
					<p className="text-sm text-zinc-500">
						{sandbox?.editing
							? "Build your own shape. Drag to orbit, scroll to zoom. Click a face of a cube to put a new cube against it, or switch to Remove and click a cube."
							: mode === "2d"
							? "Click a square, then one of its highlighted destinations. Match the target shape."
							: "Drag to orbit, scroll to zoom. Click a cube, then a destination. Pack the cubes into the green corner of the box (the origin), leaving no gaps towards it."}
					</p>
				</header>

				{sandbox?.editing ? (
					<SandboxPanel
						sandbox={sandbox}
						current={mode === "3d" ? level : null}
						onTool={(tool) => editSandbox({ tool })}
						onReset={(cells) => editSandbox({ cells })}
						onSolve={solveSandbox}
					/>
				) : (
				<>
				{sandbox ? (
					<section className="flex flex-col gap-2">
						<span className="text-sm font-medium">Your shape</span>
						<p className="text-sm text-zinc-500">
							{level.start.length} cubes from the sandbox. The paper&apos;s solver compacts them inside their bounding box; step
							through its moves below.
						</p>
						<div className="flex gap-1.5">
							<button className={button} onClick={() => openSandbox(level.start.map((c) => [c[0], c[1], c[2] ?? 0] as Cell))}>
								Edit shape
							</button>
							<button className={button} onClick={() => openSandbox(SANDBOX_START)}>
								New shape
							</button>
						</div>
					</section>
				) : lesson && lessonIndex !== null ? (
					<section className="flex flex-col gap-2 rounded-md border border-sky-200 bg-sky-50/60 p-3 dark:border-sky-900 dark:bg-sky-950/40">
						<span className="text-xs font-medium uppercase tracking-wide text-sky-700 dark:text-sky-300">
							Lesson {lessonIndex + 1} of {lessons.length}
						</span>
						<h2 className="font-semibold">{lesson.title}</h2>
						{lesson.text.map((paragraph, i) => (
							<p key={i} className="text-sm">
								{paragraph}
							</p>
						))}
						<div className="flex gap-1.5">
							<button className={button} disabled={lessonIndex === 0} onClick={() => openLesson(lessonIndex - 1)}>
								Previous
							</button>
							{lessonIndex + 1 < lessons.length ? (
								<button className={button} onClick={() => openLesson(lessonIndex + 1)}>
									Next lesson
								</button>
							) : (
								<button
									className={button}
									onClick={() => {
										setLessonIndex(null);
										loadLevel(levels2D[0]);
									}}
								>
									On to the levels
								</button>
							)}
						</div>
					</section>
				) : (
					<>
					<section className="flex flex-col gap-2">
						<label className="text-sm font-medium" htmlFor="level">
							Level
						</label>
						<select
							id="level"
							className="rounded-md border border-zinc-300 bg-transparent px-2 py-1.5 text-sm dark:border-zinc-700"
							value={level.id}
							onChange={(e) => {
								const next = levels.find((l) => l.id === e.target.value);
								if (next) loadLevel(next);
							}}
						>
							{levels.map((l) => (
								<option key={l.id} value={l.id}>
									{l.name} ({l.start.length} {noun}s)
								</option>
							))}
							{!levels.includes(level) && (
								<option value={level.id}>
									{level.name} ({level.start.length} {noun}s)
								</option>
							)}
						</select>
						<p className="text-sm text-zinc-500">{level.description}</p>
					</section>

					<RandomLevelForm key={mode} mode={mode} onGenerate={loadLevel} />

					<LevelFile
						level={level}
						onLoad={(next) => {
							setLessonIndex(null);
							loadLevel(next);
						}}
					/>
					</>
				)}

				<section className="flex flex-col gap-2">
					<div className="flex items-baseline justify-between">
						<span className="text-sm font-medium">Moves</span>
						<span className="font-mono text-sm tabular-nums">
							{cursor} / {moves.length}
						</span>
					</div>
					<div className="flex flex-wrap gap-1.5">
						<button className={button} disabled={cursor === 0} onClick={() => dispatch({ type: "seek", cursor: 0 })} title="Go to start">
							⏮
						</button>
						<button className={button} disabled={cursor === 0} onClick={() => dispatch({ type: "undo" })} title="Undo (←)">
							◀
						</button>
						<button
							className={button}
							disabled={moves.length === 0}
							onClick={() => {
								if (isPlaying) return setPlaying(false);
								if (cursor === moves.length) dispatch({ type: "seek", cursor: 0 });
								setPlaying(true);
							}}
						>
							{isPlaying ? "Pause" : "Play"}
						</button>
						<button className={button} disabled={cursor === moves.length} onClick={() => dispatch({ type: "redo" })} title="Redo (→)">
							▶
						</button>
						<button
							className={button}
							disabled={cursor === moves.length}
							onClick={() => dispatch({ type: "seek", cursor: moves.length })}
							title="Go to end"
						>
							⏭
						</button>
						<button
							className={button}
							onClick={() => {
								dispatch({ type: "restart" });
								setPlaying(false);
							}}
							title="Back to the start position and clear all moves"
						>
							Reset
						</button>
						<button
							className={button}
							disabled={hinting}
							onClick={() => void requestHint()}
							title="Suggest a next move from a verified continuation"
						>
							{hinting ? "Thinking…" : "Hint"}
						</button>
					</div>
					{state.feedback && (
						<p className={`rounded-md border px-3 py-2 text-sm ${feedbackStyle[state.feedback.tone]}`}>{state.feedback.message}</p>
					)}
				</section>

				{mode === "2d" ? (
					<section className="flex flex-col gap-1.5 text-sm text-zinc-600 dark:text-zinc-400">
						<span className="font-medium text-zinc-900 dark:text-zinc-100">Legend</span>
						<Legend className="fill-sky-500" round>
							slide destination
						</Legend>
						<Legend className="fill-violet-500" round>
							convex transition destination
						</Legend>
						<Legend className="fill-none stroke-amber-500">supporting neighbours (hover a destination)</Legend>
						<Legend className="fill-none stroke-zinc-400" dashed>
							corner that must stay empty
						</Legend>
						<Legend className="fill-emerald-500/10 stroke-emerald-500" dashed>
							target
						</Legend>
						<Legend className="fill-sky-500 stroke-emerald-200">square already on a target cell</Legend>
					</section>
				) : (
					<section className="flex flex-col gap-1.5 text-sm text-zinc-600 dark:text-zinc-400">
						<span className="font-medium text-zinc-900 dark:text-zinc-100">Legend</span>
						<Legend className="fill-sky-500">slide destination</Legend>
						<Legend className="fill-violet-500">convex transition destination</Legend>
						<Legend className="fill-zinc-400/50">not allowed (click it to see why)</Legend>
						<Legend className="fill-none stroke-amber-500">supporting neighbours (hover a destination)</Legend>
						<Legend className="fill-none stroke-zinc-400">corner that must stay empty</Legend>
						<Legend className="fill-none stroke-emerald-500">the box; one cube may step just outside it</Legend>
						<Legend className="fill-emerald-500/20 stroke-emerald-500">walls meeting at the origin: the corner to fill</Legend>
						<span>Axes start at the origin: x red, y green, z blue (up). Hover a cube to see its coordinates.</span>
					</section>
				)}

				<SolverPanel
					name={SOLVER_NAMES[mode]}
					run={solverRun}
					// Phases describe the solver's moves only while those are the loaded moves.
					current={solverRun.status === "done" && solverRun.moves === moves ? solverRun : null}
					cursor={cursor}
					onRun={() => void runPaperSolver()}
					onRunWithoutFallbacks={mode === "3d" ? () => void runPaperSolver(level, true) : undefined}
					onCancel={() => {
						cancel();
						setSolverRun({ status: "idle" });
					}}
					onSeek={(index) => {
						setPlaying(false);
						dispatch({ type: "seek", cursor: index });
					}}
				/>

				<section className="flex flex-col gap-2">
					<label className="text-sm font-medium" htmlFor="moves">
						Move list (JSON)
					</label>
					<textarea
						id="moves"
						className="h-40 rounded-md border border-zinc-300 bg-transparent p-2 font-mono text-xs dark:border-zinc-700"
						placeholder={mode === "2d" ? '[\n  {"from": [1, 1], "to": [0, 1]}\n]' : '[\n  {"from": [1, 0, 1], "to": [0, 0, 1]}\n]'}
						spellCheck={false}
						value={movesText}
						onChange={(e) => setMovesText(e.target.value)}
					/>
					{textError && <p className="text-sm text-rose-600 dark:text-rose-400">{textError}</p>}
					<div className="flex flex-wrap gap-1.5">
						<button className={button} disabled={movesText.trim() === ""} onClick={loadMoves}>
							Load moves
						</button>
						<button className={button} disabled={moves.length === 0} onClick={() => setMovesText(formatMoves(moves, mode))}>
							Export my moves
						</button>
						<button
							className={button}
							onClick={showSolution}
							title="The level's known solution, a shortest one for small levels, or else the paper solver's"
						>
							Show solution
						</button>
					</div>
					<p className="text-xs text-zinc-500">
						Loading replays the list through the rules engine from the level start and stops at the first illegal move.
					</p>
				</section>
				</>
				)}
			</aside>
		</div>
	);
}

function SolverPanel({
	name,
	run,
	current,
	cursor,
	onRun,
	onRunWithoutFallbacks,
	onCancel,
	onSeek,
}: {
	name: string;
	run: SolverRun;
	current: { moves: Move[]; phases: Phase[]; ms: number; stopped?: string } | null;
	cursor: number;
	onRun: () => void;
	onRunWithoutFallbacks?: () => void;
	onCancel: () => void;
	onSeek: (index: number) => void;
}) {
	// The phase of the move just played, or of the first move at the start.
	const index = Math.max(cursor - 1, 0);
	const active = current?.phases.findIndex((p) => index >= p.start && index < p.end) ?? -1;

	return (
		<section className="flex flex-col gap-2">
			<div className="flex items-baseline justify-between gap-2">
				<span className="text-sm font-medium">Paper solver</span>
				<span className="text-xs text-zinc-500">{name}</span>
			</div>
			<div className="flex flex-wrap gap-1.5">
				<button className={button} disabled={run.status === "running"} onClick={onRun}>
					{run.status === "running" ? "Solving…" : "Run solver"}
				</button>
				{onRunWithoutFallbacks && (
					<button className={button} disabled={run.status === "running"} onClick={onRunWithoutFallbacks}>Run without fallbacks</button>
				)}
				{run.status === "running" && (
					<button className={button} onClick={onCancel}>
						Cancel
					</button>
				)}
			</div>
			{run.status === "error" && <p className="text-sm text-rose-600 dark:text-rose-400">{run.message}</p>}
			{current?.stopped && (
				<div className="flex flex-col items-start gap-2 text-sm text-rose-600 dark:text-rose-400">
					<p>Stopped after {current.moves.length} moves. {current.stopped}</p>
					{current.moves.length > 0 && <button className={button} onClick={() => onSeek(current.moves.length)}>Jump to stopping point</button>}
				</div>
			)}
			{current && (
				<>
					<p className="text-xs text-zinc-500">
						{current.moves.length} moves in {current.phases.length} steps, found in {Math.max(1, Math.round(current.ms))} ms. Every move was checked by the
						rules engine.
					</p>
					<ol className="max-h-48 overflow-y-auto rounded-md border border-zinc-200 text-xs dark:border-zinc-800">
						{current.phases.map((phase, i) => (
							<li key={i}>
								<button
									className={`flex w-full justify-between gap-2 px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
										i === active ? "bg-amber-100 font-medium dark:bg-amber-900/40" : ""
									}`}
									onClick={() => onSeek(phase.start)}
									title="Jump to the start of this step"
								>
									<span>{phase.name}</span>
									<span className="shrink-0 font-mono tabular-nums text-zinc-500">
										{phase.start + 1}–{phase.end}
									</span>
								</button>
							</li>
						))}
					</ol>
				</>
			)}
		</section>
	);
}

const DIFFICULTIES = {
	"2d": {
		easy: { size: 5, scrambleMoves: 6 },
		medium: { size: 8, scrambleMoves: 15 },
		hard: { size: 14, scrambleMoves: 40 },
	},
	"3d": {
		easy: { size: 4, scrambleMoves: 0 },
		medium: { size: 6, scrambleMoves: 0 },
		hard: { size: 10, scrambleMoves: 0 },
	},
};

const randomSeed = () => Math.floor(Math.random() * 100_000);

/** An emptied number input reports NaN; show it as empty rather than "NaN". */
const inputValue = (n: number) => (Number.isNaN(n) ? "" : n);

function SandboxPanel({
	sandbox,
	current,
	onTool,
	onReset,
	onSolve,
}: {
	sandbox: Sandbox;
	current: Level | null;
	onTool: (tool: EditTool) => void;
	onReset: (cells: Cell[]) => void;
	onSolve: () => void;
}) {
	const config = new Configuration(sandbox.cells);
	const box = config.boundingBox();
	const size = [0, 1, 2].map((i) => box.max[i] - box.min[i] + 1).join(" × ");
	const compact = compactedInBox(box).isReached(config);
	return (
		<section className="flex flex-col gap-3">
			<div className="flex flex-col gap-1.5">
				<span className="text-sm font-medium">Tool</span>
				<div className="flex gap-1.5" role="radiogroup" aria-label="Tool">
					{(["add", "remove"] as const).map((tool) => (
						<button
							key={tool}
							role="radio"
							aria-checked={sandbox.tool === tool}
							className={`${button} ${sandbox.tool === tool ? "bg-zinc-900 text-white hover:bg-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-100" : ""}`}
							onClick={() => onTool(tool)}
						>
							{tool === "add" ? "Add cubes" : "Remove cubes"}
						</button>
					))}
				</div>
			</div>
			<p className="text-sm text-zinc-500">
				{sandbox.cells.length} of at most {SANDBOX_MAX_CUBES} cubes · bounding box {size}.{" "}
				{compact ? "The shape is already compact." : "The solver compacts the cubes into the corner of this box."}
			</p>
			{sandbox.message && <p className={`rounded-md border px-3 py-2 text-sm ${feedbackStyle.error}`}>{sandbox.message}</p>}
			<div className="flex flex-wrap gap-1.5">
				<button className={`${button} font-medium`} onClick={onSolve} disabled={compact}>
					Solve with Peters et al.
				</button>
				<button className={button} onClick={() => onReset([[0, 0, 0]])}>
					Clear
				</button>
				{current && current.mode === "3d" && !current.id.startsWith("sandbox-") && (
					<button className={button} onClick={() => onReset(current.start.map((c) => [c[0], c[1], c[2]] as Cell))}>
						Copy level &ldquo;{current.name}&rdquo;
					</button>
				)}
			</div>
		</section>
	);
}

function RandomLevelForm({ mode, onGenerate }: { mode: Level["mode"]; onGenerate: (level: Level) => void }) {
	const difficulties = DIFFICULTIES[mode];
	const [size, setSize] = useState(difficulties.medium.size);
	const [scrambleMoves, setScrambleMoves] = useState(difficulties.medium.scrambleMoves);
	const [seed, setSeed] = useState(1);
	const [error, setError] = useState<string | null>(null);

	function generate(options: { size: number; scrambleMoves: number; seed: number }) {
		try {
			onGenerate(mode === "2d" ? generateLevel2D(options) : generateLevel3D(options));
			setError(null);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
	}

	const input = "w-full rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm tabular-nums dark:border-zinc-700";

	return (
		<section className="flex flex-col gap-2">
			<span className="text-sm font-medium">Random level</span>
			<div className="flex flex-wrap gap-1.5">
				{(Object.keys(difficulties) as (keyof typeof difficulties)[]).map((name) => (
					<button
						key={name}
						className={`${button} capitalize`}
						onClick={() => {
							const options = { ...difficulties[name], seed: randomSeed() };
							setSize(options.size);
							setScrambleMoves(options.scrambleMoves);
							setSeed(options.seed);
							generate(options);
						}}
					>
						{name}
					</button>
				))}
			</div>
			<form
				className={`grid gap-2 ${mode === "2d" ? "grid-cols-3" : "grid-cols-2"}`}
				onSubmit={(e) => {
					e.preventDefault();
					generate({ size, scrambleMoves, seed });
				}}
			>
				<label className="flex flex-col gap-1 text-xs text-zinc-500">
					{mode === "2d" ? "Squares" : "Cubes"}
					<input className={input} type="number" min={3} max={40} value={inputValue(size)} onChange={(e) => setSize(e.target.valueAsNumber)} />
				</label>
				{mode === "2d" && (
					<label className="flex flex-col gap-1 text-xs text-zinc-500">
						Scramble
						<input
							className={input}
							type="number"
							min={1}
							max={200}
							value={inputValue(scrambleMoves)}
							onChange={(e) => setScrambleMoves(e.target.valueAsNumber)}
						/>
					</label>
				)}
				<label className="flex flex-col gap-1 text-xs text-zinc-500">
					Seed
					<input className={input} type="number" min={0} value={inputValue(seed)} onChange={(e) => setSeed(e.target.valueAsNumber)} />
				</label>
				<button type="submit" className={`${button} ${mode === "2d" ? "col-span-3" : "col-span-2"}`}>
					Generate
				</button>
			</form>
			{error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
			<p className="text-xs text-zinc-500">
				{mode === "2d"
					? "The same squares, scramble and seed always give the same level. Every generated level comes with a solution checked by the rules engine."
					: "The same cubes and seed always give the same level. Levels up to 6 cubes come with a shortest solution; larger ones with the paper solver’s solution."}
			</p>
		</section>
	);
}

/** Import a level from JSON, or export the current one (see parseLevel for the format). */
function LevelFile({ level, onLoad }: { level: Level; onLoad: (level: Level) => void }) {
	const [text, setText] = useState("");
	const [error, setError] = useState<string | null>(null);

	function download() {
		const url = URL.createObjectURL(new Blob([levelToJson(level)], { type: "application/json" }));
		const link = document.createElement("a");
		link.href = url;
		link.download = `${level.id}.json`;
		link.click();
		URL.revokeObjectURL(url);
	}

	return (
		<details className="group flex flex-col gap-2">
			<summary className="cursor-pointer text-sm font-medium">Level file (JSON)</summary>
			<div className="mt-2 flex flex-col gap-2">
				<textarea
					aria-label="Level JSON"
					className="h-32 rounded-md border border-zinc-300 bg-transparent p-2 font-mono text-xs dark:border-zinc-700"
					placeholder={'{"mode": "2d", "name": "My level",\n "start": [[0, 0], [1, 0], [1, 1]],\n "target": [[0, 0], [1, 0], [0, 1]]}'}
					spellCheck={false}
					value={text}
					onChange={(e) => setText(e.target.value)}
				/>
				{error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
				<div className="flex flex-wrap gap-1.5">
					<button
						className={button}
						disabled={text.trim() === ""}
						onClick={() => {
							try {
								onLoad(parseLevel(JSON.parse(text)));
								setError(null);
							} catch (e) {
								setError(e instanceof Error ? e.message : String(e));
							}
						}}
					>
						Load level
					</button>
					<button className={button} onClick={() => setText(levelToJson(level))}>
						Show this level
					</button>
					<button className={button} onClick={download}>
						Download
					</button>
				</div>
				<p className="text-xs text-zinc-500">
					Fields: mode (&quot;2d&quot; or &quot;3d&quot;), start, target (2D only), and optionally id, name, description and par. The 3D box is the bounding box of
					the start.
				</p>
			</div>
		</details>
	);
}

function Legend({ className, round, dashed, children }: { className: string; round?: boolean; dashed?: boolean; children: string }) {
	return (
		<span className="flex items-center gap-2">
			<svg viewBox="0 0 1 1" className="h-4 w-4 shrink-0">
				{round ? (
					<circle cx={0.5} cy={0.5} r={0.25} className={className} />
				) : (
					<rect x={0.1} y={0.1} width={0.8} height={0.8} rx={0.15} strokeWidth={0.1} strokeDasharray={dashed ? "0.15 0.1" : undefined} className={className} />
				)}
			</svg>
			{children}
		</span>
	);
}
