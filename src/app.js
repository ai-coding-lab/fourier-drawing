const TAU = Math.PI * 2;
const SAMPLE_COUNT = 220;
const COMPONENT_OPTIONS = [4, 8, 30];
const DEFAULT_PRESET = "heart";
const DEMO_DURATION = 15;
const DEMO_STEPS = [
    { components: 4, name: "ROUGH", hint: "最小限の成分で大まかな形だけを再構成" },
    { components: 8, name: "BALANCED", hint: "中間成分が加わって形の特徴が見えてくる" },
    { components: 30, name: "PRECISE", hint: "細部まで滑らかにつながる高精細表示" },
];
const COMPARISON_PALETTE = {
    4: [255, 179, 71],
    8: [0, 212, 255],
    30: [231, 247, 255],
};

const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");

const componentButtons = Array.from(document.querySelectorAll(".componentButton"));

const componentValue = document.getElementById("componentValue");
const progressValue = document.getElementById("progressValue");
const stageName = document.getElementById("stageName");
const stageHint = document.getElementById("stageHint");
const timelineFill = document.getElementById("timelineFill");
const accuracyItems = Array.from(document.querySelectorAll(".accuracyItem"));
const accuracyLabels = Object.fromEntries(
    COMPONENT_OPTIONS.map((limit) => [limit, document.getElementById(`accuracy-${limit}`)])
);
const accuracyFills = Object.fromEntries(
    COMPONENT_OPTIONS.map((limit) => [limit, document.getElementById(`accuracy-fill-${limit}`)])
);

const state = {
    demoElapsed: 0,
    stageIndex: 0,
    segmentProgress: 0,
    progress: 0,
    componentLimit: 4,
    terms: [],
    sampled: [],
    source: [],
    comparisonTraces: {},
    accuracyScores: {},
    trails: {},
    lastFrameTime: 0,
    preset: "circle",
};

function complex(re, im) {
    return { re, im };
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function rgba(limit, alpha) {
    const [r, g, b] = COMPARISON_PALETTE[limit];
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function polyline(points, closed = true) {
    const list = points.map(([x, y]) => ({ x, y }));
    if (closed && list.length > 1) {
        list.push({ ...list[0] });
    }
    return list;
}

function arcPoints(count, mapFn) {
    const points = [];
    for (let i = 0; i < count; i += 1) {
        const t = i / count;
        const [x, y] = mapFn(t);
        points.push({ x, y });
    }
    return points;
}

function createPresets() {
    const presets = {
        circle: {
            label: "Circle",
            points: arcPoints(180, (t) => [Math.cos(t * TAU), Math.sin(t * TAU)]),
        },
        square: {
            label: "Square",
            points: polyline([
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
            ]),
        },
        star: {
            label: "Star",
            points: (() => {
                const pts = [];
                for (let i = 0; i < 10; i += 1) {
                    const radius = i % 2 === 0 ? 1.2 : 0.5;
                    const angle = -Math.PI / 2 + i * Math.PI / 5;
                    pts.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
                }
                return polyline(pts);
            })(),
        },
        heart: {
            label: "Heart",
            points: arcPoints(240, (t) => {
                const a = t * TAU;
                const x = 16 * Math.sin(a) ** 3;
                const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
                return [x / 18, -y / 18];
            }),
        },
        infinity: {
            label: "Infinity",
            points: arcPoints(240, (t) => {
                const a = t * TAU;
                const x = Math.sin(a);
                const y = 0.66 * Math.sin(a) * Math.cos(a);
                return [x * 1.15, y * 1.7];
            }),
        },
        a: {
            label: "Letter A",
            points: polyline([
                [-0.95, 1.0],
                [-0.2, -1.0],
                [0.2, -1.0],
                [0.95, 1.0],
                [0.55, 1.0],
                [0.32, 0.3],
                [-0.32, 0.3],
                [-0.55, 1.0],
            ]),
        },
        b: {
            label: "Letter B",
            points: polyline([
                [-0.95, -1.05],
                [-0.95, 1.05],
                [0.15, 1.05],
                [0.62, 0.75],
                [0.68, 0.35],
                [0.35, 0.0],
                [0.68, -0.34],
                [0.62, -0.75],
                [0.15, -1.05],
                [-0.95, -1.05],
                [-0.15, -0.72],
                [0.22, -0.42],
                [0.18, -0.1],
                [-0.15, 0.0],
                [0.22, 0.1],
                [0.18, 0.42],
                [-0.15, 0.72],
                [-0.95, 1.05],
            ]),
        },
        c: {
            label: "Letter C",
            points: arcPoints(180, (t) => {
                const angle = Math.PI * (0.18 + t * 1.64);
                const x = Math.cos(angle) * 1.02;
                const y = Math.sin(angle) * 1.08;
                return [x + 0.16, y];
            }),
        },
    };

    return presets;
}

const presets = createPresets();

function normalizePoints(points) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const point of points) {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
    }

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const size = Math.max(maxX - minX, maxY - minY) || 1;

    return points.map((point) => ({
        x: (point.x - centerX) / size * 2.2,
        y: (point.y - centerY) / size * 2.2,
    }));
}

function getLength(points) {
    let length = 0;
    for (let i = 1; i < points.length; i += 1) {
        const dx = points[i].x - points[i - 1].x;
        const dy = points[i].y - points[i - 1].y;
        length += Math.hypot(dx, dy);
    }
    return length;
}

function resamplePoints(points, targetCount) {
    if (points.length < 2) {
        return [];
    }

    const totalLength = getLength(points);
    const step = totalLength / targetCount;
    const sampled = [complex(points[0].x, points[0].y)];

    let currentIndex = 1;
    let previous = { ...points[0] };
    let segmentStart = { ...points[0] };
    let distanceOnSegment = 0;

    while (currentIndex < points.length) {
        const current = points[currentIndex];
        const segmentLength = Math.hypot(current.x - segmentStart.x, current.y - segmentStart.y);

        if (segmentLength === 0) {
            segmentStart = current;
            previous = current;
            currentIndex += 1;
            continue;
        }

        if (distanceOnSegment + segmentLength >= step) {
            const ratio = (step - distanceOnSegment) / segmentLength;
            const nextPoint = {
                x: lerp(segmentStart.x, current.x, ratio),
                y: lerp(segmentStart.y, current.y, ratio),
            };
            sampled.push(complex(nextPoint.x, nextPoint.y));
            segmentStart = nextPoint;
            distanceOnSegment = 0;
            previous = nextPoint;
        } else {
            distanceOnSegment += segmentLength;
            segmentStart = current;
            previous = current;
            currentIndex += 1;
        }

        if (sampled.length >= targetCount) {
            break;
        }
    }

    while (sampled.length < targetCount) {
        sampled.push(complex(previous.x, previous.y));
    }

    return sampled;
}

function dft(points) {
    const n = points.length;
    const terms = [];

    for (let k = 0; k < n; k += 1) {
        const freq = k <= n / 2 ? k : k - n;
        let re = 0;
        let im = 0;

        for (let i = 0; i < n; i += 1) {
            const angle = TAU * freq * i / n;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            re += points[i].re * cos + points[i].im * sin;
            im += -points[i].re * sin + points[i].im * cos;
        }

        re /= n;
        im /= n;
        terms.push({
            freq,
            re,
            im,
            amp: Math.hypot(re, im),
            phase: Math.atan2(im, re),
        });
    }

    terms.sort((a, b) => b.amp - a.amp);
    return terms;
}

function createClosedShape(rawPoints) {
    const points = rawPoints.map((point) => Array.isArray(point) ? { x: point[0], y: point[1] } : point);
    const normalized = normalizePoints(points);
    const closed = normalized.slice();
    const first = normalized[0];
    const last = normalized[normalized.length - 1];
    if (first.x !== last.x || first.y !== last.y) {
        closed.push({ ...first });
    }
    return closed;
}

function loadShape(rawPoints, label, key = "custom") {
    const closed = createClosedShape(rawPoints);
    const sampled = resamplePoints(closed, SAMPLE_COUNT);
    state.source = closed;
    state.sampled = sampled;
    state.terms = dft(sampled);
    state.comparisonTraces = Object.fromEntries(
        COMPONENT_OPTIONS.map((limit) => [limit, buildTrace(limit)])
    );
    state.accuracyScores = computeAccuracyScores();
    state.trails = Object.fromEntries(
        COMPONENT_OPTIONS.map((limit) => [limit, []])
    );
    state.lastFrameTime = 0;
    state.progress = 0;
    state.preset = key;
}

function getCanvasSize() {
    const ratio = window.devicePixelRatio || 1;
    const rect = stage.getBoundingClientRect();
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function getSceneMetrics() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    return {
        width,
        height,
        centerX: width / 2,
        centerY: height * 0.61,
        scale: Math.min(width, height) * 0.312,
        maxRadius: Math.min(width, height) * 0.28,
    };
}

function getPointAtProgress(progress, limit = state.componentLimit) {
    let x = 0;
    let y = 0;
    const circles = [];
    const componentLimit = Math.min(limit, state.terms.length);

    for (let i = 0; i < componentLimit; i += 1) {
        const term = state.terms[i];
        const prevX = x;
        const prevY = y;
        const angle = term.phase + TAU * term.freq * progress;
        x += term.amp * Math.cos(angle);
        y += term.amp * Math.sin(angle);
        circles.push({
            x: prevX,
            y: prevY,
            radius: term.amp,
            tipX: x,
            tipY: y,
            freq: term.freq,
        });
    }

    return { x, y, circles };
}

function buildTrace(limit, samples = 260) {
    const trace = [];
    for (let i = 0; i <= samples; i += 1) {
        const progress = i / samples;
        const point = getPointAtProgress(progress, limit);
        trace.push({ x: point.x, y: point.y });
    }
    return trace;
}

function buildPartialTrace(limit, progress, samples = 180) {
    const trace = [];
    const clamped = Math.max(0.001, progress);
    const steps = Math.max(2, Math.round(samples * clamped));
    for (let i = 0; i <= steps; i += 1) {
        const point = getPointAtProgress((clamped * i) / steps, limit);
        trace.push({ x: point.x, y: point.y });
    }
    return trace;
}

function computeAccuracyScores() {
    const errors = COMPONENT_OPTIONS.map((limit) => {
        const reconstructed = buildTrace(limit, SAMPLE_COUNT - 1);
        let totalError = 0;
        for (let i = 0; i < state.sampled.length; i += 1) {
            const sourcePoint = state.sampled[i];
            const tracePoint = reconstructed[i] || reconstructed[reconstructed.length - 1];
            totalError += Math.hypot(sourcePoint.re - tracePoint.x, sourcePoint.im - tracePoint.y);
        }
        return { limit, error: totalError / state.sampled.length };
    });

    const minError = Math.min(...errors.map((item) => item.error));
    const maxError = Math.max(...errors.map((item) => item.error));

    return Object.fromEntries(errors.map(({ limit, error }) => {
        const normalized = maxError === minError ? 1 : 1 - (error - minError) / (maxError - minError);
        const score = Math.round(62 + normalized * 36);
        return [limit, score];
    }));
}

function getDemoState() {
    const segmentDuration = DEMO_DURATION / DEMO_STEPS.length;
    const stageIndex = Math.min(Math.floor(state.demoElapsed / segmentDuration), DEMO_STEPS.length - 1);
    const stageStart = stageIndex * segmentDuration;
    const stageProgress = (state.demoElapsed - stageStart) / segmentDuration;
    return {
        stageIndex,
        stageProgress,
        totalProgress: state.demoElapsed / DEMO_DURATION,
        step: DEMO_STEPS[stageIndex],
    };
}

function worldToScreen(point, metrics) {
    return {
        x: metrics.centerX + point.x * metrics.scale,
        y: metrics.centerY + point.y * metrics.scale,
    };
}

function drawBackground(metrics, time) {
    const { width, height } = metrics;
    ctx.clearRect(0, 0, width, height);

    const pulse = 0.5 + 0.5 * Math.sin(time * 0.00025);
    const glow = ctx.createRadialGradient(
        width * (0.32 + pulse * 0.15),
        height * 0.22,
        0,
        width * 0.5,
        height * 0.42,
        width * 0.72
    );
    glow.addColorStop(0, "rgba(0, 212, 255, 0.16)");
    glow.addColorStop(0.55, "rgba(255, 179, 71, 0.06)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(0, 212, 255, 0.09)";
    ctx.lineWidth = 1;
    for (let y = 90; y < height - 170; y += 46) {
        ctx.beginPath();
        ctx.moveTo(30, y);
        ctx.lineTo(width - 30, y);
        ctx.stroke();
    }
    for (let x = 36; x < width - 36; x += 44) {
        ctx.beginPath();
        ctx.moveTo(x, 90);
        ctx.lineTo(x, height - 170);
        ctx.stroke();
    }

}

function drawComparisonTraces(metrics, demoState) {
    for (let index = 0; index < COMPONENT_OPTIONS.length; index += 1) {
        const limit = COMPONENT_OPTIONS[index];
        const trace = state.comparisonTraces[limit];
        if (!trace || trace.length < 2) {
            continue;
        }

        if (index > demoState.stageIndex) {
            continue;
        }

        const isActive = demoState.step.components === limit;
        const baseAlpha = index < demoState.stageIndex ? 0.28 : 0.18 + demoState.stageProgress * 0.62;
        ctx.beginPath();
        const first = worldToScreen(trace[0], metrics);
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < trace.length; i += 1) {
            const point = worldToScreen(trace[i], metrics);
            ctx.lineTo(point.x, point.y);
        }
        ctx.strokeStyle = rgba(limit, baseAlpha);
        ctx.lineWidth = isActive ? 2.2 : 1.35;
        ctx.shadowColor = rgba(limit, baseAlpha + 0.12);
        ctx.shadowBlur = isActive ? 18 : 6;
        ctx.stroke();

        const labelPoint = worldToScreen(trace[Math.floor(trace.length * (0.14 + limit / 100))], metrics);
        ctx.fillStyle = rgba(limit, 0.86);
        ctx.font = "11px Space Mono, monospace";
        ctx.fillText(String(limit), labelPoint.x + 6, labelPoint.y - 6);
    }
    ctx.shadowBlur = 0;
}

function drawReferenceShape(metrics) {
    if (!state.source.length) {
        return;
    }

    ctx.save();
    ctx.beginPath();
    const first = worldToScreen(state.source[0], metrics);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < state.source.length; i += 1) {
        const point = worldToScreen(state.source[i], metrics);
        ctx.lineTo(point.x, point.y);
    }
    ctx.strokeStyle = "rgba(231, 247, 255, 0.22)";
    ctx.lineWidth = 2;
    ctx.shadowColor = "rgba(231, 247, 255, 0.18)";
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.restore();
}

function drawTrails(metrics, demoState) {
    for (let index = 0; index < COMPONENT_OPTIONS.length; index += 1) {
        const limit = COMPONENT_OPTIONS[index];
        const trace = state.trails[limit];
        if (!trace || trace.length < 2 || index > demoState.stageIndex) {
            continue;
        }

        const isActive = limit === demoState.step.components;
        const alpha = isActive ? 0.9 : 0.4;
        for (let i = 1; i < trace.length; i += 1) {
            const from = worldToScreen(trace[i - 1], metrics);
            const to = worldToScreen(trace[i], metrics);
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.strokeStyle = rgba(limit, alpha);
            ctx.lineWidth = isActive ? 2.4 : 1.8;
            ctx.shadowColor = rgba(limit, isActive ? 0.72 : 0.36);
            ctx.shadowBlur = isActive ? 10 : 6;
            ctx.stroke();
        }
    }
    ctx.shadowBlur = 0;
}

function drawEpicycles(metrics, result) {
    const circles = result.circles;
    for (let i = 0; i < circles.length; i += 1) {
        const circle = circles[i];
        const center = worldToScreen({ x: circle.x, y: circle.y }, metrics);
        const tip = worldToScreen({ x: circle.tipX, y: circle.tipY }, metrics);
        const radius = circle.radius * metrics.scale;
        const emphasis = Math.max(0, 1 - i / Math.max(circles.length, 1));

        if (i > 0 && radius < metrics.width * 0.42) {
            ctx.beginPath();
            ctx.arc(center.x, center.y, radius, 0, TAU);
            ctx.strokeStyle = `rgba(0, 212, 255, ${0.18 + emphasis * 0.38})`;
            ctx.lineWidth = 1 + emphasis;
            ctx.shadowColor = `rgba(0, 212, 255, ${0.22 + emphasis * 0.28})`;
            ctx.shadowBlur = 4 + emphasis * 7;
            ctx.stroke();
        }

        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.28 + emphasis * 0.36})`;
        ctx.lineWidth = 1.1 + emphasis * 1.1;
        ctx.shadowColor = "rgba(255, 255, 255, 0.35)";
        ctx.shadowBlur = 4 + emphasis * 5;
        ctx.stroke();
    }

    const head = worldToScreen({ x: result.x, y: result.y }, metrics);
    ctx.beginPath();
    ctx.arc(head.x, head.y, 6.5, 0, TAU);
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(255,255,255,0.95)";
    ctx.shadowBlur = 20;
    ctx.fill();
    ctx.shadowBlur = 0;
}

function updateHud(demoState) {
    componentValue.textContent = demoState.step.components;
    stageName.textContent = demoState.step.name;
    stageHint.textContent = demoState.step.hint;
    progressValue.textContent = `${Math.round(demoState.totalProgress * 100)}%`;
    timelineFill.style.width = `${demoState.totalProgress * 100}%`;
    componentButtons.forEach((button) => {
        const value = Number(button.dataset.components);
        button.classList.toggle("is-active", value === demoState.step.components);
        button.style.opacity = value <= demoState.step.components ? "1" : "0.45";
    });
    accuracyItems.forEach((item) => {
        const value = Number(item.dataset.components);
        item.classList.toggle("is-active", value === demoState.step.components);
    });
    COMPONENT_OPTIONS.forEach((limit) => {
        accuracyLabels[limit].textContent = `${state.accuracyScores[limit]}%`;
        accuracyFills[limit].style.width = `${state.accuracyScores[limit]}%`;
    });
}

function tick(time) {
    const metrics = getSceneMetrics();
    const delta = state.lastFrameTime ? (time - state.lastFrameTime) / 1000 : 0;
    state.lastFrameTime = time;
    state.demoElapsed = (time / 1000) % DEMO_DURATION;
    const demoState = getDemoState();
    const stageChanged = demoState.stageIndex !== state.stageIndex || demoState.stageProgress < state.segmentProgress;

    if (stageChanged) {
        if (demoState.stageIndex === 0) {
            state.trails = Object.fromEntries(
                COMPONENT_OPTIONS.map((limit) => [limit, []])
            );
        }
        state.progress = demoState.stageProgress;
    }

    state.stageIndex = demoState.stageIndex;
    state.segmentProgress = demoState.stageProgress;
    state.componentLimit = demoState.step.components;
    if (!stageChanged) {
        state.progress += delta * (1 / (DEMO_DURATION / DEMO_STEPS.length));
    }
    if (state.progress >= 1 || state.progress < demoState.stageProgress - 0.1) {
        state.progress = demoState.stageProgress;
    }

    const result = getPointAtProgress(state.progress, state.componentLimit);
    const activeTrail = state.trails[state.componentLimit];
    const last = activeTrail[activeTrail.length - 1];
    if (!last || Math.hypot(last.x - result.x, last.y - result.y) > 0.006) {
        activeTrail.push({ x: result.x, y: result.y });
    }

    drawBackground(metrics, time);
    drawReferenceShape(metrics);
    drawTrails(metrics, demoState);
    drawEpicycles(metrics, result);
    updateHud(demoState);

    requestAnimationFrame(tick);
}

function applyPreset(key) {
    const preset = presets[key];
    if (!preset) {
        return;
    }
    loadShape(preset.points, preset.label, key);
}

function bindEvents() {
    window.addEventListener("resize", getCanvasSize);
}

function init() {
    getCanvasSize();
    bindEvents();
    applyPreset(DEFAULT_PRESET);
    requestAnimationFrame(tick);
}

init();
