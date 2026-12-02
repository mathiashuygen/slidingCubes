import { notFound } from "next/navigation";
import { EmbeddedSquareGoal } from "./EmbeddedSquareGoal";
import { EmbeddedViewer } from "./EmbeddedViewer";
import { type Level3D, levels2D, levels3D } from "@/game/levels";

const finished: Level3D = {
	mode: "3d",
	id: "finished",
	name: "Finished configuration",
	description: "Every occupied cell has a filled box back to the origin.",
	start: [[0, 0, 0], [0, 0, 1], [0, 0, 2], [1, 0, 0], [1, 0, 1], [0, 1, 0]],
};

const examples = [...levels3D, finished, ...levels2D];

export const dynamicParams = false;

export function generateStaticParams() {
	return examples.map(({ id }) => ({ level: id }));
}

export default async function ViewerPage({ params }: { params: Promise<{ level: string }> }) {
	const { level } = await params;
	const example = examples.find(({ id }) => id === level);
	if (!example) notFound();

	return example.mode === "2d"
		? <EmbeddedSquareGoal level={example} />
		: <EmbeddedViewer level={example} />;
}
