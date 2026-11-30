import { notFound } from "next/navigation";
import { OperationAnimation, PrimitiveAnimation } from "../../animations";
import { operationDemoNames } from "../../operationDemos";

export const dynamicParams = false;

export function generateStaticParams() {
	return [...operationDemoNames, "slide", "convex"].map((operation) => ({ operation }));
}

export default async function AnimationPage({ params }: PageProps<"/report/animation/[operation]">) {
	const { operation } = await params;
	if (operation === "slide" || operation === "convex") {
		return (
			<main className="h-dvh" aria-label={operation === "slide" ? "Slide" : "Convex transition"}>
				<PrimitiveAnimation name={operation} />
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
