import { notFound } from "next/navigation";
import { OperationAnimation } from "../../animations";
import { operationDemoNames } from "../../operationDemos";

export const dynamicParams = false;

export function generateStaticParams() {
	return operationDemoNames.map((operation) => ({ operation }));
}

export default async function AnimationPage({ params }: PageProps<"/report/animation/[operation]">) {
	const { operation } = await params;
	const name = operationDemoNames.find((demo) => demo === operation);
	if (!name) notFound();

	return (
		<main className="h-dvh" aria-label={`Sliding cubes operation ${name}`}>
			<OperationAnimation name={name} embedded />
		</main>
	);
}
