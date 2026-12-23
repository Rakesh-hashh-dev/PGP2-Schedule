// Chart artwork for shared recaps. All chart geometry comes from the recap data.
const PALETTE = ["#e2bb70", "#9d9bff", "#69dbc5", "#ff9cab", "#81bdf9"];

function type(ctx, value, x, y, size, color, width = 900, weight = 600) {
  ctx.font = `${weight} ${size}px Arial, sans-serif`;
  ctx.fillStyle = color;
  ctx.fillText(String(value), x, y, width);
}

function panel(ctx, x, y, w, h, color, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(28, h / 3));
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function axis(ctx, x, y, w, h, colors) {
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x, y + h * i / 4);
    ctx.lineTo(x + w, y + h * i / 4);
    ctx.stroke();
  }
}

function workload(ctx, stats, box, colors) {
  const { x, y, w, h } = box;
  const weeks = stats.weeklyLoad;
  const max = Math.max(1, ...weeks.map(week => week.hours));
  const left = x + 70;
  const top = y + 55;
  const width = w - 100;
  const height = h - 120;
  axis(ctx, left, top, width, height, colors);
  for (let i = 0; i <= 2; i++) type(ctx, +(max * (1 - i / 2)).toFixed(1) + "h", x + 4, top + i * height / 2 + 7, 23, colors.muted, 62);
  const points = weeks.map((week, i) => ({
    x: left + (weeks.length === 1 ? .5 : i / (weeks.length - 1)) * width,
    y: top + height * (1 - week.hours / max), week,
  }));
  if (!points.length) return;
  const gradient = ctx.createLinearGradient(0, top, 0, top + height);
  gradient.addColorStop(0, colors.accent + "80");
  gradient.addColorStop(1, colors.accent + "08");
  ctx.beginPath();
  ctx.moveTo(points[0].x, top + height);
  points.forEach(point => ctx.lineTo(point.x, point.y));
  ctx.lineTo(points.at(-1).x, top + height);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.beginPath();
  points.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
  ctx.strokeStyle = colors.accent;
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.stroke();
  const peak = points.reduce((a, b) => a.week.hours >= b.week.hours ? a : b);
  ctx.fillStyle = colors.gold;
  ctx.beginPath();
  ctx.arc(peak.x, peak.y, 10, 0, Math.PI * 2);
  ctx.fill();
  type(ctx, "PEAK " + peak.week.hours + "h", Math.min(peak.x, x + w - 190), peak.y - 19, 24, colors.gold, 180, 800);
  const every = Math.max(1, Math.ceil(points.length / 5));
  points.forEach((point, i) => {
    if (i % every === 0 || i === points.length - 1) type(ctx, "W" + point.week.index, Math.min(point.x, x + w - 44), top + height + 37, 22, colors.muted, 44);
  });
}

function ring(ctx, segments, box, centerValue, centerLabel, colors) {
  const { x, y, w, h } = box;
  const total = segments.reduce((sum, item) => sum + item.value, 0);
  const stacked = h > 700;
  const radius = stacked ? Math.min(h * .25, w * .28) : Math.min(h * .34, w * .19);
  const cx = x + w * (stacked ? .5 : .26);
  const cy = y + h * (stacked ? .34 : .5);
  ctx.lineWidth = radius * .26;
  ctx.strokeStyle = colors.line;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  let angle = -Math.PI / 2;
  for (const item of segments) {
    const end = angle + Math.PI * 2 * item.value / Math.max(total, 1);
    if (item.value > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, angle, end);
      ctx.strokeStyle = item.color;
      ctx.stroke();
    }
    angle = end;
  }
  ctx.textAlign = "center";
  type(ctx, centerValue, cx, cy + 8, Math.min(94, radius * .6), colors.ink, radius * 1.5, 800);
  type(ctx, centerLabel, cx, cy + radius * .4, Math.min(23, radius * .24), colors.muted, radius * 1.5);
  ctx.textAlign = "left";
  const legendX = stacked ? x + w * .08 : x + w * .52;
  const row = stacked ? Math.min(66, h * .30 / segments.length) : Math.min(88, (h - 28) / segments.length);
  const start = stacked ? y + h * .67 : cy - segments.length * row / 2 + row * .65;
  segments.forEach((item, i) => {
    const yy = start + i * row;
    panel(ctx, legendX, yy - 19, 18, 18, item.color);
    type(ctx, item.label, legendX + 34, yy, stacked ? 32 : 26, colors.ink, w * (stacked ? .65 : .30));
    ctx.textAlign = "right";
    type(ctx, item.display ?? item.value, x + w - 10, yy, stacked ? 32 : 27, colors.gold, w * .18, 800);
    ctx.textAlign = "left";
  });
}

function heatmap(ctx, rhythm, box, colors) {
  const { x, y, w, h } = box;
  const gap = 9;
  const label = 96;
  const cellW = (w - label - gap * 7) / 7;
  const cellH = (h - 70 - gap * rhythm.rows.length) / rhythm.rows.length;
  rhythm.dayLabels.forEach((day, i) => type(ctx, day.slice(0, 3), x + label + i * (cellW + gap), y + 26, 24, colors.muted, cellW));
  rhythm.rows.forEach((row, i) => {
    const yy = y + 44 + i * (cellH + gap);
    type(ctx, row.shortLabel, x, yy + cellH * .65, 23, colors.muted, label - 8);
    row.cells.forEach((cell, j) => {
      const xx = x + label + j * (cellW + gap);
      panel(ctx, xx, yy, cellW, cellH, colors.line);
      if (cell.hours > 0) {
        ctx.globalAlpha = .22 + .78 * cell.intensity;
        panel(ctx, xx, yy, cellW, cellH, colors.accent);
        ctx.globalAlpha = 1;
      }
    });
  });
  type(ctx, "LOW", x + label, y + h - 3, 20, colors.muted, 100);
  for (let i = 0; i < 5; i++) {
    ctx.globalAlpha = .20 + i * .20;
    panel(ctx, x + label + 75 + i * 32, y + h - 20, 25, 17, colors.accent);
  }
  ctx.globalAlpha = 1;
  type(ctx, "HIGH CLASS HOURS", x + label + 250, y + h - 3, 20, colors.muted, w - label - 250);
}

function ranking(ctx, courses, box, colors) {
  const { x, y, w, h } = box;
  const top = courses.slice(0, 4);
  const max = Math.max(1, ...top.map(course => course.hours));
  const row = h / Math.max(1, top.length);
  top.forEach((course, i) => {
    const yy = y + i * row;
    type(ctx, String(i + 1).padStart(2, "0"), x, yy + 25, 25, colors.gold, 60);
    type(ctx, course.code === course.name ? course.code : course.code + " · " + course.name, x + 70, yy + 25, row > 100 ? 34 : 26, colors.ink, w - 200);
    ctx.textAlign = "right";
    type(ctx, course.hours + "h", x + w, yy + 25, 26, colors.gold, 120);
    ctx.textAlign = "left";
    const barHeight = Math.max(8, Math.min(48, row - 48));
    panel(ctx, x + 70, yy + 44, w - 70, barHeight, colors.line);
    if (course.hours > 0) panel(ctx, x + 70, yy + 44, (w - 70) * course.hours / max, barHeight, i === 0 ? colors.gold : colors.accent);
  });
}

function dayTimeline(ctx, day, box, colors) {
  const { x, y, w, h } = box;
  const classes = day.classes.slice(0, 6);
  const row = h / Math.max(1, classes.length);
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 108, y + row * .45);
  ctx.lineTo(x + 108, y + row * (classes.length - .55));
  ctx.stroke();
  classes.forEach((session, i) => {
    const yy = y + row * (i + .45);
    type(ctx, session.start, x, yy + 6, 24, colors.muted, 90);
    ctx.beginPath();
    ctx.arc(x + 108, yy, 8, 0, Math.PI * 2);
    ctx.fillStyle = colors.gold;
    ctx.fill();
    const label = session.code || session.name;
    if (row > 90) panel(ctx, x + 132, yy - 34, w - 136, 68, colors.line);
    type(ctx, label, x + 145, yy + 6, row > 90 ? 32 : 27, colors.ink, w - 315);
    ctx.textAlign = "right";
    type(ctx, session.end, x + w, yy + 6, 24, colors.muted, 100);
    ctx.textAlign = "left";
  });
}

function comparisons(ctx, comparison, attendance, box, colors) {
  const { x, y, w, h } = box;
  const metrics = comparison.metrics.filter(metric => attendance || !["attendance", "skips"].includes(metric.id)).slice(0, 5);
  const row = h / Math.max(1, metrics.length);
  metrics.forEach((metric, i) => {
    const yy = y + i * row;
    const max = Math.max(1, metric.current, metric.previous);
    type(ctx, metric.label, x, yy + 22, 23, colors.ink, w * .52);
    ctx.textAlign = "right";
    type(ctx, metric.previous + metric.unit + " → " + metric.current + metric.unit, x + w, yy + 22, 24, colors.gold, w * .45);
    ctx.textAlign = "left";
    const barH = Math.max(4, Math.min(30, (row - 38) / 2));
    panel(ctx, x, yy + 30, w * metric.previous / max, barH, colors.muted);
    panel(ctx, x, yy + 33 + barH, w * metric.current / max, barH, colors.accent);
  });
}

function emblem(ctx, box, colors, value, label, count) {
  const { x, y, w, h } = box;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(h * .41, w * .36);
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < count; i++) {
    ctx.rotate(Math.PI * 2 / count);
    ctx.strokeStyle = i % 2 ? colors.gold : colors.accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, -r * .43, r * .27, r * .58, 0, 0, Math.PI * 2);
    const fill = ctx.createLinearGradient(0, -r, r, 0);
    fill.addColorStop(0, colors.gold + "70");
    fill.addColorStop(1, colors.accent + "25");
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * .51, 0, Math.PI * 2);
  ctx.fillStyle = colors.panel;
  ctx.fill();
  ctx.textAlign = "center";
  type(ctx, value, 0, 4, Math.min(86, r * .50), colors.gold, r * .94, 800);
  type(ctx, label, 0, r * .23, Math.min(21, r * .20), colors.ink, r * 1.25);
  ctx.restore();
}

export function drawPremiumInfographic(ctx, id, stats, options, attendance, box, colors) {
  switch (id) {
    case "workload":
    case "highlights":
      workload(ctx, stats, box, colors);
      break;
    case "attendance":
      ring(ctx, [
        { value: stats.present, label: "Present", color: "#69dbc5" },
        { value: stats.absent, label: "Skipped", color: "#ff9cab" },
        { value: stats.unmarked, label: "Unmarked", color: colors.muted },
      ], box, stats.attendancePct + "%", "of marked", colors);
      break;
    case "summary": {
      const segments = stats.courses.slice(0, 4).map((course, i) => ({ value: course.hours, label: course.code, display: course.hours + "h", color: PALETTE[i] }));
      const remaining = stats.courses.slice(4).reduce((sum, course) => sum + course.hours, 0);
      if (remaining > 0) segments.push({ value: remaining, label: "Other courses", display: +remaining.toFixed(1) + "h", color: PALETTE[4] });
      ring(ctx, segments, box, stats.totalHours + "h", "classroom", colors);
      break;
    }
    case "courses":
      ranking(ctx, stats.courses, box, colors);
      break;
    case "rhythm":
      heatmap(ctx, stats.rhythm, box, colors);
      break;
    case "day":
      dayTimeline(ctx, stats.busiestDay, box, colors);
      break;
    case "comparison":
      comparisons(ctx, options.comparison, attendance, box, colors);
      break;
    case "personality":
      emblem(ctx, box, colors, stats.courseCount, "courses", { consistent: 12, morning: 18, evening: 7, peak: 5, specialist: 8, steady: 10 }[stats.archetype.id] || 10);
      break;
    case "companion":
      emblem(ctx, box, colors, options.companion.days, "days together", 16);
      break;
  }
}

export function drawPremiumCard(ctx, { slide, stats, options, attendance, height, theme, title, subtitle, rows, termLabel, userName, page, total }) {
  const light = theme.id === "paper";
  const colors = {
    ink: light ? "#27192e" : "#fff8ef",
    muted: light ? "#624d64" : "#d2c8e5",
    gold: light ? "#955311" : "#f3d496",
    accent: theme.accent,
    line: light ? "#d5bedb" : "#ffffff29",
    panel: light ? "#fffaf2" : "#150f29",
  };
  const compact = height < 1400;
  const margin = 62;
  const gradient = ctx.createLinearGradient(0, 0, 1080, height);
  gradient.addColorStop(0, theme.background);
  gradient.addColorStop(1, light ? "#fff4e5" : "#080a18");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, height);
  panel(ctx, 28, 28, 1024, height - 56, "#ffffff00", colors.gold + "66");
  type(ctx, "TERMFLOW  /  WRAPPED", margin, 95, 28, colors.gold, 660, 800);
  ctx.textAlign = "right";
  type(ctx, termLabel || "My term", 1018, 95, 29, colors.ink, 300);
  ctx.textAlign = "left";
  if (userName) type(ctx, userName, margin, 142, 29, colors.muted);
  const titleY = compact ? 230 : 300;
  type(ctx, title, margin, titleY, compact ? 74 : 100, colors.ink, 956, 900);
  type(ctx, subtitle, margin, titleY + 48, 31, colors.muted, 956, 500);
  const chartY = titleY + 83;
  const footerY = height - 75;
  const statsHeight = compact ? 190 : 310;
  const chartH = footerY - chartY - statsHeight - 54;
  panel(ctx, margin, chartY, 956, chartH, colors.panel, colors.line);
  const chartLabel = { summary: "CLASSROOM TIME BY COURSE", highlights: "CLASSROOM HOURS BY WEEK", workload: "WEEKLY CLASSROOM HOURS", courses: "HOURS BY COURSE", attendance: "COMPLETED SESSION BREAKDOWN", rhythm: "CLASS DENSITY · WEEKDAY × TIME", comparison: "PREVIOUS → CURRENT", day: "CLASS TIMELINE · FIRST SIX", personality: "ACADEMIC ARCHETYPE", companion: "COMPANION JOURNEY" }[slide.id];
  type(ctx, chartLabel, margin + 28, chartY + 39, 23, colors.gold, 892, 800);
  drawPremiumInfographic(ctx, slide.id, stats, options, attendance, { x: margin + 28, y: chartY + 62, w: 900, h: chartH - 86 }, colors);
  const columns = rows.length === 4 ? 2 : Math.min(3, rows.length);
  const gridRows = Math.ceil(rows.length / Math.max(1, columns));
  const gap = 12;
  const cellW = (956 - gap * (columns - 1)) / Math.max(1, columns);
  const cellH = (statsHeight - gap * (gridRows - 1)) / Math.max(1, gridRows);
  rows.forEach(([value, label], i) => {
    const x = margin + (i % columns) * (cellW + gap);
    const y = chartY + chartH + 22 + Math.floor(i / columns) * (cellH + gap);
    panel(ctx, x, y, cellW, cellH, colors.panel, colors.line);
    type(ctx, value, x + 18, y + cellH * .48, Math.min(58, cellH * .37), colors.gold, cellW - 36, 800);
    type(ctx, label, x + 18, y + cellH * .78, Math.min(26, cellH * .21), colors.ink, cellW - 36, 500);
  });
  type(ctx, "pgp2.termflow.tech", margin, footerY, 25, colors.muted, 600);
  ctx.textAlign = "right";
  type(ctx, page + " / " + total, 1018, footerY, 25, colors.gold, 100);
  ctx.textAlign = "left";
}
