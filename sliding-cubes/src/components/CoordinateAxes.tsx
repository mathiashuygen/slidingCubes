"use client";

import { useEffect, useMemo } from "react";
import { CanvasTexture, SRGBColorSpace, Vector3 } from "three";
import type { Cell } from "@/engine";

const AXES = [
	{ dir: new Vector3(1, 0, 0), color: "#ef4444", label: "x" },
	{ dir: new Vector3(0, 1, 0), color: "#22c55e", label: "y" },
	{ dir: new Vector3(0, 0, 1), color: "#3b82f6", label: "z" },
];

export function CoordinateAxes({ corner, size, topDown = false, labelHeight }: {
	corner: Cell;
	size: readonly number[];
	topDown?: boolean;
	labelHeight?: number;
}) {
	const [x, y, z] = corner;
	const origin = new Vector3(x, y, z + 0.006);
	return (
		<>
			{AXES.slice(0, topDown ? 2 : 3).map(({ dir, color, label }, axis) => {
				const length = size[axis] + 1;
				return (
					<group key={label}>
						<arrowHelper args={[dir, origin, length, color, 0.3, 0.18]} />
						<Label
							position={origin.clone().addScaledVector(dir, length + 0.35)}
							text={label}
							color={color}
							background="rgba(255, 255, 255, 0.9)"
							height={labelHeight}
						/>
					</group>
				);
			})}
		</>
	);
}

/**
 * Text drawn on a canvas and shown as a sprite, so it always faces the camera
 * and stays readable in front of cubes.
 */
export function Label({ position, text, color = "#ffffff", background, height = 0.4 }: {
	position: Vector3; text: string; color?: string; background?: string; height?: number;
}) {
	const texture = useMemo(() => {
		const scale = 4;
		const font = `600 ${16 * scale}px ui-sans-serif, system-ui, sans-serif`;
		const canvas = document.createElement("canvas");
		const ctx = canvas.getContext("2d")!;
		ctx.font = font;
		const padding = background ? 7 * scale : 0;
		canvas.width = Math.ceil(ctx.measureText(text).width) + 2 * padding;
		canvas.height = 26 * scale;
		if (background) {
			ctx.fillStyle = background;
			ctx.beginPath();
			ctx.roundRect(0, 0, canvas.width, canvas.height, 6 * scale);
			ctx.fill();
		}
		// Resizing the canvas resets its state, so set the font again.
		ctx.font = font;
		ctx.fillStyle = color;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(text, canvas.width / 2, canvas.height / 2);
		const result = new CanvasTexture(canvas);
		result.colorSpace = SRGBColorSpace;
		return result;
	}, [text, color, background]);
	useEffect(() => () => texture.dispose(), [texture]);

	const aspect = texture.image.width / texture.image.height;
	return (
		<sprite position={position} scale={[height * aspect, height, 1]} renderOrder={10} raycast={() => null}>
			<spriteMaterial map={texture} depthTest={false} transparent toneMapped={false} />
		</sprite>
	);
}

