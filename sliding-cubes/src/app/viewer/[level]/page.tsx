import { notFound } from "next/navigation";
import { EmbeddedViewer } from "./EmbeddedViewer";
import { levels3D } from "@/game/levels";

export const dynamicParams = false;

export function generateStaticParams() {
	return levels3D.map(({ id }) => ({ level: id }));
}

export default async function ViewerPage({ params }: { params: Promise<{ level: string }> }) {
	const { level } = await params;
	const example = levels3D.find(({ id }) => id === level);
	if (!example) notFound();

	return <EmbeddedViewer level={example} />;
}
