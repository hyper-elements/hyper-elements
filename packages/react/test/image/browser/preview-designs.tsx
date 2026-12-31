// The designs browser-entry.test.ts draws in Node and in Chromium: one module, imported by the test (the sources) and
// by in-browser.mjs (bundled with the built entries), so both sides draw the same thing.
import type { ComponentProps } from "react";
import { Canvas, Circle, Column, Email, Heading, Rect, Row, Svg, Text } from "@hyper-elements/react";

/** The font's family, which the test gives the Canvas (as a data: URI) and emailImages() (as bytes). */
export const FAMILY = "Liberation";

/** A Canvas with text, boxes side by side and a rounded corner. */
export function card(title: string, fonts?: ComponentProps<typeof Canvas>["fonts"]) {
  return (
    <Canvas width={480} height={200} fonts={fonts} style={{ backgroundColor: "#0f172a", padding: 32, gap: 12, color: "#ffffff", fontFamily: FAMILY }}>
      <Heading level={1} style={{ fontSize: 36, lineHeight: 1.2, fontWeight: 400 }}>
        {title}
      </Heading>
      <Row style={{ gap: 12 }}>
        <Column style={{ backgroundColor: "#6366f1", height: 40, borderRadius: 8 }} />
        <Column style={{ width: 120, backgroundColor: "#0ea5e9", height: 40 }} />
      </Row>
    </Canvas>
  );
}

/** An Email with two Canvases and an Svg of its own: three pictures. */
export const email = (
  <Email title="Launch week">
    {card("Launch week")}
    <Text>Five days of new things, one a day.</Text>
    <Svg width={120} height={60} title="Badge">
      <Rect width={120} height={60} rx={10} style={{ fill: "#1e293b" }} />
      <Circle cx={30} cy={30} r={18} style={{ fill: "#f59e0b" }} />
    </Svg>
    {card("Day two")}
  </Email>
);
