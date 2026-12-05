export type Point = { x: number; y: number };

export type Box = { x: number; y: number; w: number; h: number };

export type Segment = { x1: number; y1: number; x2: number; y2: number };

export type RelierLayout = {
  leftBoxes: Box[];
  rightBoxes: Box[];
  leftDots: Point[];
  rightDots: Point[];
  decorations: Segment[];
  gutter: Box;
  dotRadius: number;
};

const DOT_RADIUS = 2.2;
const GUTTER_RATIO = 0.22;

function boxEdges(box: Box): Segment[] {
  const x2 = box.x + box.w;
  const y2 = box.y + box.h;
  return [
    { x1: box.x, y1: box.y, x2, y2: box.y },
    { x1: x2, y1: box.y, x2, y2 },
    { x1: box.x, y1: y2, x2, y2 },
    { x1: box.x, y1: box.y, x2: box.x, y2 },
  ];
}

export function distancePointToSegment(point: Point, segment: Segment): number {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const length2 = dx * dx + dy * dy;
  if (length2 === 0) {
    const ex = point.x - segment.x1;
    const ey = point.y - segment.y1;
    return Math.hypot(ex, ey);
  }
  const t = Math.max(
    0,
    Math.min(1, ((point.x - segment.x1) * dx + (point.y - segment.y1) * dy) / length2),
  );
  return Math.hypot(point.x - (segment.x1 + t * dx), point.y - (segment.y1 + t * dy));
}

export function relierLayout(count: number, area: Box): RelierLayout {
  const safe = Math.max(1, count);
  const gutterW = Math.max(28, area.w * GUTTER_RATIO);
  const boxW = (area.w - gutterW) / 2;
  const rowGap = 4;
  const rowH = (area.h - rowGap * (safe - 1)) / safe;
  const leftBoxes: Box[] = [];
  const rightBoxes: Box[] = [];
  const leftDots: Point[] = [];
  const rightDots: Point[] = [];

  for (let index = 0; index < safe; index += 1) {
    const y = area.y + index * (rowH + rowGap);
    const left = { x: area.x, y, w: boxW, h: rowH };
    const right = { x: area.x + boxW + gutterW, y, w: boxW, h: rowH };
    leftBoxes.push(left);
    rightBoxes.push(right);
    leftDots.push({ x: left.x + left.w + gutterW * 0.28, y: y + rowH / 2 });
    rightDots.push({ x: right.x - gutterW * 0.28, y: y + rowH / 2 });
  }

  const decorations = [...leftBoxes.flatMap(boxEdges), ...rightBoxes.flatMap(boxEdges)];
  const gutter = {
    x: area.x + boxW,
    y: area.y,
    w: gutterW,
    h: area.h,
  };

  return {
    leftBoxes,
    rightBoxes,
    leftDots,
    rightDots,
    decorations,
    gutter,
    dotRadius: DOT_RADIUS,
  };
}

export function dotsClearOfDecorations(layout: RelierLayout, minGap = 2): boolean {
  const dots = [...layout.leftDots, ...layout.rightDots];
  const needed = layout.dotRadius + minGap;
  for (const dot of dots) {
    for (const segment of layout.decorations) {
      if (distancePointToSegment(dot, segment) < needed) {
        return false;
      }
    }
  }
  return true;
}

export function connectingLines(layout: RelierLayout, leftIndexToRightIndex: number[]): Segment[] {
  return leftIndexToRightIndex.map((rightIndex, leftIndex) => {
    const from = layout.leftDots[leftIndex];
    const to = layout.rightDots[rightIndex];
    return { x1: from?.x ?? 0, y1: from?.y ?? 0, x2: to?.x ?? 0, y2: to?.y ?? 0 };
  });
}

/** Une ligne de liaison ne traverse un autre point que si elle s'y arrête. */
export function connectionsMissOtherDots(layout: RelierLayout, links: Segment[]): boolean {
  const dots = [...layout.leftDots, ...layout.rightDots];
  for (const link of links) {
    for (const dot of dots) {
      const atEnd =
        Math.hypot(dot.x - link.x1, dot.y - link.y1) <= layout.dotRadius + 0.2 ||
        Math.hypot(dot.x - link.x2, dot.y - link.y2) <= layout.dotRadius + 0.2;
      if (atEnd) continue;
      if (distancePointToSegment(dot, link) <= layout.dotRadius + 0.2) {
        return false;
      }
    }
  }
  return true;
}
