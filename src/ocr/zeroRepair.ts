/**
 * GDS terminals print zero with a slash or a dot through it. Tesseract reads
 * those as 8, 6 or @, which turns 20DEC into 26DEC without any warning. This
 * removes the mark inside the zero before the image is read.
 *
 * Works on a grey image, one byte per pixel, dark text on a light background.
 */

interface Region {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
  sumX: number;
  sumY: number;
  /** First pixel in reading order. */
  first: number;
  touchesEdge: boolean;
}

/** Groups touching pixels that satisfy `inside`. Returns a label per pixel and the regions. */
function labelRegions(width: number, height: number, inside: (at: number) => boolean, diagonal: boolean) {
  const labels = new Int32Array(width * height);
  const parent: number[] = [0];
  const find = (label: number): number => {
    let root = label;
    while (parent[root] !== root) root = parent[root];
    let walk = label;
    while (parent[walk] !== root) [parent[walk], walk] = [root, parent[walk]];
    return root;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x;
      if (!inside(at)) continue;
      let label = 0;
      const join = (other: number) => {
        if (!other) return;
        if (!label) label = find(other);
        else {
          const root = find(other);
          if (root !== label) {
            const [low, high] = root < label ? [root, label] : [label, root];
            parent[high] = low;
            label = low;
          }
        }
      };
      if (x > 0) join(labels[at - 1]);
      if (y > 0) {
        join(labels[at - width]);
        if (diagonal && x > 0) join(labels[at - width - 1]);
        if (diagonal && x < width - 1) join(labels[at - width + 1]);
      }
      if (!label) {
        label = parent.length;
        parent.push(label);
      }
      labels[at] = label;
    }
  }
  const regions = new Map<number, Region>();
  for (let at = 0; at < labels.length; at += 1) {
    if (!labels[at]) continue;
    const label = find(labels[at]);
    labels[at] = label;
    const x = at % width;
    const y = (at - x) / width;
    const region = regions.get(label);
    const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
    if (!region) {
      regions.set(label, { minX: x, maxX: x, minY: y, maxY: y, area: 1, sumX: x, sumY: y, first: at, touchesEdge: edge });
    } else {
      region.minX = Math.min(region.minX, x);
      region.maxX = Math.max(region.maxX, x);
      region.maxY = y;
      region.area += 1;
      region.sumX += x;
      region.sumY += y;
      region.touchesEdge ||= edge;
    }
  }
  return { labels, regions };
}

const widthOf = (region: Region) => region.maxX - region.minX + 1;
const heightOf = (region: Region) => region.maxY - region.minY + 1;

/** Returns how many zeros were repaired. Changes `grey` in place. */
export function repairZeros(grey: Uint8ClampedArray, width: number, height: number, threshold = 128): number {
  const { labels, regions } = labelRegions(width, height, (at) => grey[at] >= threshold, false);
  const counters = [...regions.entries()].filter(([, region]) =>
    !region.touchesEdge && heightOf(region) >= 5 && heightOf(region) <= 160 && widthOf(region) <= 120 && region.area >= 6);
  let repaired = 0;

  /*
   * A slash splits the inside of a zero in two. The upper part narrows towards
   * the left and the lower part begins on the right. In an 8 or a B both parts
   * share the same centre line, so they are left alone.
   */
  const rowCenter = (label: number, region: Region, y: number) => {
    let sum = 0;
    let count = 0;
    for (let x = region.minX; x <= region.maxX; x += 1) {
      if (labels[y * width + x] !== label) continue;
      sum += x;
      count += 1;
    }
    return sum / count;
  };
  const separation = (labelA: number, a: Region, labelB: number, b: Region) => {
    const aFirst = a.sumY / a.area <= b.sumY / b.area;
    const [upper, lower] = aFirst ? [a, b] : [b, a];
    const [upperLabel, lowerLabel] = aFirst ? [labelA, labelB] : [labelB, labelA];
    const tall = Math.max(a.maxY, b.maxY) - Math.min(a.minY, b.minY) + 1;
    const wide = Math.max(a.maxX, b.maxX) - Math.min(a.minX, b.minX) + 1;
    const shared = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) + 1;
    const looksSplit = wide / tall >= 0.2 && wide / tall <= 0.95
      && Math.min(heightOf(a), heightOf(b)) >= tall * 0.3
      && lower.minY - upper.maxY <= tall * 0.3
      && shared >= wide * 0.3
      && Math.max(a.area, b.area) / Math.min(a.area, b.area) < 3.5
      && rowCenter(lowerLabel, lower, lower.minY) - rowCenter(upperLabel, upper, upper.maxY) >= wide * 0.35;
    return looksSplit ? Math.hypot(a.sumX / a.area - b.sumX / b.area, a.sumY / a.area - b.sumY / b.area) : Infinity;
  };
  const partner = new Map<number, number>();
  counters.forEach(([label, region]) => {
    let best = Infinity;
    for (const [otherLabel, other] of counters) {
      if (otherLabel === label || other.minX > region.maxX + 40 || other.maxX < region.minX - 40) continue;
      const gap = separation(label, region, otherLabel, other);
      if (gap < best) {
        best = gap;
        partner.set(label, otherLabel);
      }
    }
  });
  for (const [label, otherLabel] of partner) {
    if (partner.get(otherLabel) !== label || label > otherLabel) continue;
    const [a, b] = [regions.get(label)!, regions.get(otherLabel)!];
    // Both parts together outline the open middle of the zero. Clear that whole ellipse.
    const [left, right] = [Math.min(a.minX, b.minX), Math.max(a.maxX, b.maxX)];
    const [top, bottom] = [Math.min(a.minY, b.minY), Math.max(a.maxY, b.maxY)];
    const [radiusX, radiusY] = [(right - left + 1) / 2, (bottom - top + 1) / 2];
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right; x += 1) {
        const dx = (x - (left + right) / 2) / radiusX;
        const dy = (y - (top + bottom) / 2) / radiusY;
        if (dx * dx + dy * dy <= 1) grey[y * width + x] = 255;
      }
    }
    repaired += 1;
  }

  /* A dot sits alone in the middle of the zero. */
  const counterLabels = new Map(counters);
  const marks = labelRegions(width, height, (at) => grey[at] < threshold, true);
  for (const [mark, region] of marks.regions) {
    if (region.touchesEdge || heightOf(region) > 90) continue;
    const around = counterLabels.get(labels[region.first - width]);
    if (!around || heightOf(around) < 8) continue;
    const shape = widthOf(around) / heightOf(around);
    const centered = Math.abs(region.sumX / region.area - (around.minX + around.maxX) / 2) <= widthOf(around) * 0.2
      && Math.abs(region.sumY / region.area - (around.minY + around.maxY) / 2) <= heightOf(around) * 0.2;
    if (!centered || shape < 0.25 || shape > 0.85 || heightOf(region) > heightOf(around) * 0.75) continue;
    for (let y = region.minY - 1; y <= region.maxY + 1; y += 1) {
      for (let x = region.minX - 1; x <= region.maxX + 1; x += 1) {
        const at = y * width + x;
        if (marks.labels[at] === mark || labels[at] !== 0) grey[at] = 255;
      }
    }
    repaired += 1;
  }
  return repaired;
}
