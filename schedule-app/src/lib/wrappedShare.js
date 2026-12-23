import { drawPremiumCard } from "./wrappedInfographics.js";

export const WRAPPED_SHARE_SLIDES = [
  { id: "highlights", label: "Highlights" },
  { id: "summary", label: "Big picture" },
  { id: "personality", label: "Personality" },
  { id: "courses", label: "Top courses" },
  { id: "workload", label: "Weekly load" },
  { id: "day", label: "Busiest day" },
  { id: "rhythm", label: "Weekly rhythm" },
  { id: "comparison", label: "Term changes" },
  { id: "attendance", label: "Attendance" },
  { id: "companion", label: "Companion" },
];

export const WRAPPED_SHARE_FORMATS = [
  { id: "story", label: "Story 9:16", height: 1920 },
  { id: "portrait", label: "Post 4:5", height: 1350 },
  { id: "square", label: "Square 1:1", height: 1080 },
];

export const WRAPPED_SHARE_THEMES = [
  ["aurora", "Aurora", "#210e48", "#a985ff", "#ffc38f"],
  ["midnight", "Midnight", "#061830", "#52caff", "#97ffdc"],
  ["campus", "Campus", "#052d27", "#51e4ad", "#f4db74"],
  ["sunset", "Sunset", "#500d36", "#ff80ae", "#ffce75"],
  ["ink", "Ink", "#141419", "#bebbc6", "#fcff83"],
  ["paper", "Paper", "#fff4e5", "#823fb5", "#ba3026"],
].map(([id, label, background, accent, highlight]) => ({
  id, label, background, accent, highlight, swatch: `linear-gradient(135deg, ${background} 40%, ${accent} 40% 70%, ${highlight} 70%)`,
}));

export function availableSlides(stats, attendance, options = {}) {
  return WRAPPED_SHARE_SLIDES.filter(({ id }) => {
    if (id === "personality") return stats.archetype && (attendance || stats.archetype.id !== "consistent");
    if (id === "attendance") return attendance && stats.marked > 0;
    if (id === "companion") return options.companion;
    if (id === "comparison") return options.comparison?.metrics?.some(metric => attendance || !["attendance", "skips"].includes(metric.id));
    if (id === "rhythm") return stats.rhythm.busiest;
    return true;
  });
}

function cardContent(id, stats, attendance, options) {
  const { busiestDay: day, busiestWeek: peak, courses, rhythm, archetype } = stats;
  const { companion, comparison } = options;
  const hours = [stats.totalHours + "h", "Classroom time"];
  const classes = [stats.heldSessions, "Completed classes"];
  switch (id) {
    case "summary":
      return [stats.totalHours + " hours", "In the classroom", [classes, [stats.courseCount, "Courses"],
        attendance && stats.marked ? [stats.attendancePct + "%", `Attendance · ${stats.marked} marked`] : [stats.examsTaken, "Exams"]]];
    case "personality":
      return [archetype.title, archetype.description, [hours, classes]];
    case "courses":
      return ["Top courses", "Ranked by classroom hours", courses.slice(0, 4).map(c => [c.hours + "h", c.name])];
    case "workload":
      return [peak.hours + " hours", "Peak week · " + peak.rangeLabel, [[peak.sessions, "Classes"], [peak.exams.length, "Exams"]]];
    case "day":
      return [day.count + " classes", "My busiest day · " + day.label, [[day.hours + "h", "Classroom time"],
        [day.classes[0].start, "First class"], [day.classes.at(-1).end, "Last class ended"]]];
    case "rhythm":
      return [rhythm.busiest.day, "My busiest window · " + rhythm.busiest.bandLabel,
        [[rhythm.busiest.sessions, "Classes in this window"], [rhythm.busiest.hours + "h", "Classroom time"]]];
    case "comparison":
      return ["Term changes", `${comparison.previousLabel} through ${comparison.previousThrough} → ${comparison.currentLabel} through ${comparison.currentThrough}`,
        comparison.metrics.filter(m => attendance || !["attendance", "skips"].includes(m.id))
          .map(m => [`${m.delta > 0 ? "+" : ""}${m.delta}${m.deltaUnit}`, m.label])];
    case "attendance":
      return [stats.attendancePct + "%", `Attendance · ${stats.marked} of ${stats.heldSessions} classes marked`,
        [[stats.present, "Present"], [stats.absent, "Skipped"], [stats.unmarked, "Unmarked"]]];
    case "companion":
      return [companion.name, "My TermFlow companion", [[companion.days, "Days together this term"], hours]];
    default:
      return ["Term highlights", "My classroom milestones", [[peak.hours + "h", "Busiest week"], [day.count, "Classes in one day"], [courses[0].code, "Top course by hours"]]];
  }
}

function drawMotif(ctx, x, y, size, theme, petals) {
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < petals; i++) {
    ctx.rotate(2 * Math.PI / petals);
    const gradient = ctx.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, theme.accent);
    gradient.addColorStop(1, theme.highlight);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(size * .43, 0, size * .54, size * .18, .49, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawWrappedSlide(slideId, stats, termLabel, userName, page = 1, total = 1, themeId = "aurora", includeAttendance = false, options = {}) {
  const slide = availableSlides(stats, includeAttendance, options).find(item => item.id === slideId) || WRAPPED_SHARE_SLIDES[0];
  const theme = WRAPPED_SHARE_THEMES.find(item => item.id === themeId) || WRAPPED_SHARE_THEMES[0];
  const height = WRAPPED_SHARE_FORMATS.find(item => item.id === options.format)?.height || 1920;
  const scale = options.preview ? .5 : 1;
  const canvas = document.createElement("canvas");
  canvas.width = 1080 * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image rendering is unavailable.");
  ctx.scale(scale, scale);
  const ink = theme.id === "paper" ? "#27192e" : "#ffffff";
  const [title, subtitle, rows] = cardContent(slide.id, stats, includeAttendance, options);
  if (options.template === "premium") {
    drawPremiumCard(ctx, { slide, stats, options, attendance: includeAttendance, height, theme, title, subtitle, rows, termLabel, userName, page, total });
    return canvas;
  }
  const bold = options.template !== "minimal";
  const tall = height === 1920;
  const frameTop = tall ? 175 : 74;
  const bottom = height - frameTop;
  const gradient = ctx.createLinearGradient(0, 0, 1080, height);
  gradient.addColorStop(0, theme.background);
  gradient.addColorStop(1, theme.accent + "41");
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, 1080, height);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, height);
  function text(value, x, y, size, width, color = ink, weight = 700) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px Arial, sans-serif`;
    let line = String(value);
    while (line.length > 1 && ctx.measureText(line).width > width * 1.42) {
      line = line.slice(0, -2) + "…";
    }
    ctx.fillText(line, x, y, width);
  }
  const petals = slide.id === "personality"
    ? { consistent: 12, morning: 18, evening: 7, peak: 5, specialist: 8, steady: 10 }[stats.archetype.id]
    : 16;
  if (bold) drawMotif(ctx, 910, frameTop + 54, 205, theme, petals);
  text("TERMFLOW   /   WRAPPED", 68, frameTop, 32, 640, theme.highlight);
  text(termLabel || "My term", 68, frameTop + 68, 44, 605);
  if (userName) text(userName, 68, frameTop + 120, 36, 620, ink, 500);
  const titleY = frameTop + (tall ? 360 : 254);
  text(title, 64, titleY, Math.min(tall ? 128 : 104, 1850 / Math.max(1, String(title).length)), 942, ink, 900);
  text(subtitle, 70, titleY + 66, 36, 938, ink, 500);
  const chart = ["workload", "rhythm", "attendance", "highlights", "courses"].includes(slide.id);
  const rowStart = titleY + 125 + (chart ? Math.max(85, (height - 1080) * .28) : 0);
  const rowHeight = (bottom - 86 - rowStart) / rows.length;
  if (chart) {
    const depth = rowStart - titleY - 120;
    if (slide.id === "attendance") {
      let left = 70;
      for (const [count, color] of [[stats.present, theme.accent], [stats.absent, theme.highlight], [stats.unmarked, ink + "55"]]) {
        const width = 936 * count / stats.heldSessions;
        ctx.fillStyle = color;
        ctx.fillRect(left, rowStart - depth * .65, width, 28);
        left += width;
      }
    } else {
      let bars = stats.weeklyLoad.map(week => week.hours);
      if (slide.id === "rhythm") bars = stats.rhythm.rows.flatMap(row => row.cells.map(cell => cell.hours));
      if (slide.id === "courses") bars = stats.courses.slice(0, 4).map(course => course.hours);
      const width = 936 / bars.length;
      const max = Math.max(1, ...bars);
      bars.forEach((value, i) => {
        const h = Math.max(3, depth * value / max);
        ctx.fillStyle = value === max ? theme.highlight : theme.accent;
        ctx.fillRect(70 + i * width, rowStart - h - 22, width * .81, h);
      });
    }
  }
  rows.forEach(([value, label], i) => {
    const y = rowStart + i * rowHeight;
    ctx.fillStyle = ink + "20";
    ctx.fillRect(70, y, 940, 2);
    if (bold) {
      text(value, 70, y + rowHeight * .66, Math.min(78, rowHeight * .55), 300, theme.highlight);
      text(label, 406, y + rowHeight * .63, 38, 600);
    } else {
      text(label, 70, y + rowHeight * .63, 38, 590);
      ctx.textAlign = "right";
      text(value, 1010, y + rowHeight * .66, Math.min(72, rowHeight * .55), 315, theme.accent);
      ctx.textAlign = "left";
    }
  });
  text(slide.label.toUpperCase(), 70, bottom, 29, 750, theme.accent);
  text(`${page} / ${total}`, 900, bottom, 30, 110);
  return canvas;
}

export function createWrappedPreview(slideId, stats, termLabel, userName, themeId, includeAttendance, page, total, options) {
  return drawWrappedSlide(slideId, stats, termLabel, userName, page, total, themeId, includeAttendance, { ...options, preview: true }).toDataURL();
}

function canvasBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export async function buildWrappedShareFiles(slideIds, stats, termLabel, userName, themeId = "aurora", includeAttendance = false, options = {}) {
  const available = availableSlides(stats, includeAttendance, options);
  const ids = slideIds.filter((id) => available.some((slide) => slide.id === id));
  const files = [];
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index];
    const canvas = drawWrappedSlide(id, stats, termLabel, userName, index + 1, ids.length, themeId, includeAttendance, options);
    const blob = await canvasBlob(canvas);
    if (!blob) throw new Error("A story image could not be created.");
    const name = `termflow-wrapped-${String(index + 1).padStart(2, "0")}-${id}.png`;
    files.push({ name, blob, file: typeof File === "function" ? new File([blob], name, { type: "image/png" }) : null });
  }
  return files;
}

export function downloadWrappedShareFiles(files) {
  files.forEach(({ name, blob }, index) => {
    setTimeout(() => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }, index * 180);
  });
}
