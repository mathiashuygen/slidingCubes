import { notFound } from "next/navigation";
import { ChainPrincipleAnimation, OperationAnimation, PrimitiveAnimation, TenCubeCompactionAnimation } from "../../animations";
import { operationDemoNames } from "../../operationDemos";

export const dynamicParams = false;

export function generateStaticParams() {
	return [...operationDemoNames, "slide", "convex", "slide-2d", "convex-2d", "chain-principle", "ten-cube-compaction"]
		.map((operation) => ({ operation }));
}

export default async function AnimationPage({ params }: PageProps<"/report/animation/[operation]">) {
	const { operation } = await params;
	if (operation === "ten-cube-compaction") {
		return (
			<main className="h-dvh" aria-label="Compacting ten cubes">
				<TenCubeCompactionAnimation />
			</main>
		);
	}
	if (operation === "chain-principle") {
		return (
			<main className="h-dvh" aria-label="Reconfiguring the Fill the Hole level via a horizontal chain">
				<ChainPrincipleAnimation />
			</main>
		);
	}
	const flat = operation.endsWith("-2d");
	const primitive = flat ? operation.slice(0, -3) : operation;
	if (primitive === "slide" || primitive === "convex") {
		return (
			<main className="h-dvh" aria-label={primitive === "slide" ? "Slide" : "Convex transition"}>
				<PrimitiveAnimation name={primitive} flat={flat} />
			</main>
		);
	}
	const name = operationDemoNames.find((demo) => demo === operation);
	if (!name) notFound();

	return (
		<main className="h-dvh" aria-label={`Sliding cubes operation ${name}`}>
			<OperationAnimation name={name} embedded />
		</main>
	);
}
