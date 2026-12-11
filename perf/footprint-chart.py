"""Build a physical-footprint chart from a host footprint sample log.

Usage: python3 perf/footprint-chart.py RAW CSV HTML
"""

import json
import re
import sys
from pathlib import Path

CLICK_SCRIPT = r"""
const svg = document.getElementById("chart");
const ns = "http://www.w3.org/2000/svg";
const {points, span, peak, plotW, plotH} = chartConfig;
const padLeft = chartConfig.left;
const padTop = chartConfig.top;
const formatOffset = (t) => {
  const value = Math.max(0, t);
  const minutes = Math.floor(value / 60);
  const seconds = value - minutes * 60;
  if (span > 60) {
    const whole = Math.floor(seconds);
    if (seconds - whole < 0.05) return minutes + ":" + String(whole).padStart(2, "0");
    return minutes + ":" + seconds.toFixed(1).padStart(4, "0");
  }
  return (Math.abs(value - Math.round(value)) < 0.05 ? Math.round(value).toString() : value.toFixed(1)) + "s";
};
const formatMb = (mb) => (mb >= 100 ? mb.toFixed(0) : mb.toFixed(1)) + " MB";
const valueAt = (t) => {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i += 1) {
    if (t <= points[i][0]) {
      const previous = points[i - 1];
      const next = points[i];
      const portion = (t - previous[0]) / (next[0] - previous[0] || 1);
      return previous[1] + (next[1] - previous[1]) * portion;
    }
  }
  return points[points.length - 1][1];
};
svg.addEventListener("click", (event) => {
  const cursor = svg.createSVGPoint();
  cursor.x = event.clientX;
  cursor.y = event.clientY;
  const local = cursor.matrixTransform(svg.getScreenCTM().inverse());
  if (local.x < padLeft || local.x > padLeft + plotW || local.y < padTop || local.y > padTop + plotH) return;
  document.getElementById("marker")?.remove();
  const offset = (local.x - padLeft) / plotW * span;
  const mb = valueAt(offset);
  const y = padTop + plotH * (1 - mb / peak);
  const group = document.createElementNS(ns, "g");
  group.id = "marker";
  const line = document.createElementNS(ns, "line");
  line.setAttribute("x1", local.x);
  line.setAttribute("x2", local.x);
  line.setAttribute("y1", padTop);
  line.setAttribute("y2", padTop + plotH);
  line.setAttribute("stroke", "#111827");
  const label = document.createElementNS(ns, "text");
  label.setAttribute("font-size", "12");
  label.setAttribute("fill", "#111827");
  label.textContent = formatOffset(offset) + "  " + formatMb(mb);
  const plate = document.createElementNS(ns, "rect");
  plate.setAttribute("fill", "#fff");
  group.append(line, plate, label);
  svg.append(group);
  const box = label.getBBox();
  let labelX = local.x + 8;
  if (labelX + box.width > padLeft + plotW) labelX = local.x - box.width - 8;
  const labelY = Math.min(Math.max(y - 8, padTop + 14), padTop + plotH - 4);
  label.setAttribute("x", labelX);
  label.setAttribute("y", labelY);
  plate.setAttribute("x", labelX - 4);
  plate.setAttribute("y", labelY - box.height);
  plate.setAttribute("width", box.width + 8);
  plate.setAttribute("height", box.height + 4);
});
"""


def parse_samples(text):
    sizes = re.findall(r"phys_footprint:\s+([0-9.]+)\s+([KMGT]?B)", text)
    units = {"": 1, "B": 1, "KB": 1024, "MB": 1024 ** 2, "GB": 1024 ** 3, "TB": 1024 ** 4}
    points = []
    for index, (amount, unit) in enumerate(sizes):
        points.append((index, float(amount) * units.get(unit, 1) / (1024 ** 2)))
    return points


def format_offset(span, offset):
    whole = int(round(offset))
    minutes, seconds = divmod(whole, 60)
    if span > 60:
        return f"{minutes}:{seconds:02d}"
    if abs(offset - round(offset)) < 0.05:
        return f"{whole}s"
    return f"{offset:.1f}s"


def chart_markup(points):
    width, height, left, right, top, bottom = 960, 420, 72, 20, 16, 40
    if len(points) < 2:
        return "<p>Not enough samples to draw a chart.</p>"

    peak = max(mb for _, mb in points) or 1
    span = max(points[-1][0], 1)
    plot_w = width - left - right
    plot_h = height - top - bottom

    def x_of(t):
        return left + plot_w * t / span

    def y_of(mb):
        return top + plot_h * (1 - mb / peak)

    def format_mb(mb):
        return f"{mb:.0f}" if peak >= 80 else f"{mb:.1f}"

    if span > 300:
        time_marks = []
        mark = 0.0
        while mark <= span + 1e-6:
            time_marks.append(mark)
            mark += 60
    else:
        time_marks = [span * i / 8 for i in range(9)]
    ram_marks = [peak * i / 8 for i in range(9)]

    grid = []
    for mark in time_marks:
        x = x_of(mark)
        grid.append(
            f"<line x1='{x:.1f}' y1='{top}' x2='{x:.1f}' y2='{top + plot_h}' stroke='#e5e7eb'/>"
            f"<text x='{x:.1f}' y='{top + plot_h + 16}' text-anchor='middle' font-size='11' fill='#444'>{format_offset(span, mark)}</text>"
        )
    for mark in ram_marks:
        y = y_of(mark)
        grid.append(
            f"<line x1='{left}' y1='{y:.1f}' x2='{left + plot_w}' y2='{y:.1f}' stroke='#e5e7eb'/>"
            f"<text x='{left - 8}' y='{y + 4:.1f}' text-anchor='end' font-size='11' fill='#444'>{format_mb(mark)}</text>"
        )
    coords = " ".join(f"{x_of(t):.1f},{y_of(mb):.1f}" for t, mb in points)
    config = json.dumps({
        "points": [[t, round(mb, 3)] for t, mb in points],
        "span": span,
        "peak": peak,
        "left": left,
        "top": top,
        "plotW": plot_w,
        "plotH": plot_h,
    })
    return (
        f"<svg id='chart' viewBox='0 0 {width} {height}' width='{width}' height='{height}' "
        f"style='cursor:crosshair; font-family:sans-serif; background:#fff'>"
        + "".join(grid)
        + f"<polyline fill='none' stroke='#c2410c' stroke-width='2' points='{coords}'/>"
        + "</svg><script>const chartConfig = "
        + config
        + ";"
        + CLICK_SCRIPT
        + "</script>"
    )


def write_chart(raw_path, csv_path, html_path):
    points = parse_samples(Path(raw_path).read_text(errors="replace"))
    Path(csv_path).write_text(
        "sample,phys_footprint_mb\n" + "".join(f"{i},{mb:.3f}\n" for i, mb in points)
    )
    Path(html_path).write_text(
        "<!DOCTYPE html><meta charset='utf-8'><title>Physical footprint</title>"
        "<style>body{background:#fff;color:#111;font-family:sans-serif}</style>"
        "<h1>Physical footprint</h1>" + chart_markup(points)
    )
    print(html_path)


def main():
    if len(sys.argv) != 4:
        print("Usage: python3 perf/footprint-chart.py RAW CSV HTML", file=sys.stderr)
        return 1
    write_chart(*sys.argv[1:])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
