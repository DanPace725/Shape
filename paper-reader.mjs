// Pixels are grayscale bytes. Keep the reader independent of the camera and DOM.
function findMarkers(pixels, width, height) {
    const longest = Math.max(width, height);
    const maxSide = longest * 0.04;
    const minSide = Math.max(10, longest * 0.008);
    const mask = new Uint8Array(pixels.length);
    const queue = new Int32Array(pixels.length);
    const corners = [[], [], [], []];
    for (let i = 0; i < mask.length; i++) mask[i] = pixels[i] < 115 ? 1 : 0;

    // Flood-fill dark components. The four isolated registration squares are
    // larger and more solid than the type, answer circles and row dividers.
    for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue;
        mask[i] = 0;
        queue[0] = i;
        let count = 1, sumX = 0, sumY = 0;
        let left = width, right = 0, top = height, bottom = 0;
        for (let j = 0; j < count; j++) {
            const at = queue[j], x = at % width, y = Math.floor(at / width);
            sumX += x;
            sumY += y;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            for (const next of [at - 1, at + 1, at - width, at + width]) {
                if (!mask[next]) continue;
                mask[next] = 0;
                queue[count++] = next;
            }
        }
        const w = right - left + 1, h = bottom - top + 1;
        if (Math.min(w, h) < minSide || Math.max(w, h) > maxSide ||
            Math.min(w, h) < 0.62 * Math.max(w, h) || count < 0.54 * w * h) continue;
        const x = sumX / count, y = sumY / count;
        const group = y < height / 2 ? (x < width / 2 ? 0 : 1) : (x < width / 2 ? 3 : 2);
        corners[group].push({ x, y, side: Math.sqrt(count) });
    }
    for (const group of corners) {
        group.sort((a, b) => b.side - a.side);
        group.length = Math.min(group.length, 6);
    }
    return corners;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Project the unit square onto the four marker centers, allowing perspective.
function projection([a, b, c, d], { width, height, inset }) {
    const dx = a.x - b.x + c.x - d.x, dy = a.y - b.y + c.y - d.y;
    const det = (b.x-c.x)*(d.y-c.y) - (d.x-c.x)*(b.y-c.y);
    const g = (dx*(d.y-c.y) - dy*(d.x-c.x)) / det;
    const k = ((b.x-c.x)*dy - (b.y-c.y)*dx) / det;
    return (x, y) => {
        const u = (x - inset) / (width - 2*inset);
        const v = (y - inset) / (height - 2*inset);
        const divisor = 1 + g*u + k*v;
        return [
            (a.x + (b.x*(1+g)-a.x)*u + (d.x*(1+k)-a.x)*v) / divisor,
            (a.y + (b.y*(1+g)-a.y)*u + (d.y*(1+k)-a.y)*v) / divisor
        ];
    };
}

function identify(pixels, width, height, layout) {
    const [tl, tr, br, bl] = findMarkers(pixels, width, height);
    const { barcode, marker, inset } = layout;
    for (const a of tl) for (const b of tr) for (const c of br) for (const d of bl) {
        const points = [a, b, c, d];
        for (let turn = 0; turn < 4; turn++) {
            points.push(points.shift());
            const [p, q, r, s] = points;
            const horizontal = (distance(p, q) + distance(s, r)) / 2 / (layout.width - 2*inset);
            const vertical = (distance(p, s) + distance(q, r)) / 2 / (layout.height - 2*inset);
            const expected = marker * Math.sqrt(horizontal * vertical);
            if (Math.min(horizontal, vertical) < 1 || Math.abs(horizontal/vertical - 1) > 0.22 ||
                points.some(point => Math.abs(point.side / expected - 1) > 0.32)) continue;
            const project = projection(points, layout);
            const sample = (x, y) => {
                const [px, py] = project(x, y);
                return pixels[Math.round(py) * width + Math.round(px)];
            };
            let code = "";
            for (let i = 0; i < barcode.length; i++) {
                const x = barcode.x + (i + 0.5) * barcode.step;
                let gray = 0;
                for (let dx = -1; dx <= 1; dx++) for (let dy = -2; dy <= 2; dy++) {
                    gray += sample(x + dx, barcode.y + dy);
                }
                const white = sample(x, barcode.y + 9);
                code += gray / 15 < white * 0.55 ? "1" : "0";
            }
            const page = layout.pages.find(p => p.code === code);
            if (page) return { page, sample };
        }
    }
    throw new Error("Page code or corners unreadable. Use the current PDF, center one flat page and include all four squares.");
}

const ring = Array.from({ length: 36 }, (_, i) => [Math.cos(i*Math.PI/18), Math.sin(i*Math.PI/18)]);

function darkCoverage(isDark, radius, step) {
    const extent = Math.floor(radius / step) * step;
    let dark = 0, total = 0;
    for (let dx = -extent; dx <= extent; dx += step) for (let dy = -extent; dy <= extent; dy += step) {
        if (dx * dx + dy * dy > radius * radius) continue;
        if (isDark(dx, dy)) dark++;
        total++;
    }
    return dark / total;
}

function measure(sample, x, y, radius) {
    // Find the printed rim near the predicted location. Check the white space
    // just outside it so a shadow alone cannot count as an answer.
    let best = { contrast: -Infinity };
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
        let white = 0, rim = 0;
        for (const [u, v] of ring) {
            white += sample(x+dx + u*(radius+2.4), y+dy + v*(radius+2.4));
            rim += sample(x+dx + u*radius, y+dy + v*radius);
        }
        const contrast = (white - rim) / ring.length;
        if (contrast > best.contrast) best = { contrast, white: white / ring.length, dx, dy };
    }
    if (best.white < 95 || best.contrast < 26) return null;

    const isDark = (dx, dy) => sample(x + best.dx + dx, y + best.dy + dy) < best.white * 0.76;
    // Leave a margin for the printed rim and keep the center check for compact marks.
    return {
        interior: darkCoverage(isDark, radius - 1.4, 0.5),
        center: darkCoverage(isDark, Math.sqrt(10), 1)
    };
}

export function readPage(pixels, width, height, layout) {
    const { page, sample } = identify(pixels, width, height, layout);
    let unreadable = 0;
    const rows = page.rows.map(row => {
        const marks = layout.columns.map(x => measure(sample, x, row.y, layout.radius));
        const filled = marks.findIndex(mark => mark && (mark.interior > 0.50 || mark.center >= 0.60));
        const missing = marks.includes(null);
        if (missing) unreadable++;
        const uncertain = missing || marks.some((mark, i) => i !== filled &&
            (mark.interior > 0.07 || mark.center > 0.07));
        const value = uncertain ? null : filled < 0 ? "" : layout.choices[row.type][filled][0];
        return { ...row, value };
    });
    if (unreadable > rows.length / 2) throw new Error("Too many circles are unclear. Flatten the sheet, improve lighting and retake the photo.");
    return { number: page.number, rows, sample };
}
