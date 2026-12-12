import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import pilot from "./pilot-results.js";

const pageSize = [612, 792];
const left = 48;
const right = 564;
const ink = rgb(0.09, 0.19, 0.15);
const green = rgb(0.12, 0.34, 0.25);
const muted = rgb(0.29, 0.37, 0.33);
const line = rgb(0.77, 0.84, 0.80);
const pale = rgb(0.94, 0.97, 0.95);

function formatExportTimestamp(date) {
    const pad = value => String(value).padStart(2, "0");
    const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(":");
    return day + " " + time;
}

export async function generateResultsPdf({ categories, version = pilot.scoringVersion, participantName = "" }, exportedAt = new Date()) {
    const weighted = version !== 1;
    const showCoverage = version >= 3;
    const maxScore = pilot.scoreLimit(version);
    const document = await PDFDocument.create();
    document.setTitle("SHAPE Spiritual Gifts Inventory Results");
    document.setCreationDate(exportedAt);
    const regular = await document.embedFont(StandardFonts.Helvetica);
    const bold = await document.embedFont(StandardFonts.HelveticaBold);

    const name = participantName.trim().normalize();
    const nameWidth = right - 250;
    // Standard PDF Helvetica only covers WinAnsi. Use the browser's fonts for other scripts.
    const supported = new Set(bold.getCharacterSet());
    let nameImage;
    if (Array.from(name).some(char => !supported.has(char.codePointAt(0)))) {
        const canvas = window.document.createElement("canvas");
        const context = canvas.getContext("2d");
        context.font = "bold 48px sans-serif";
        canvas.width = Math.ceil(context.measureText(name).width) + 12;
        canvas.height = 80;
        context.font = "bold 48px sans-serif";
        context.fillStyle = "#173026";
        context.fillText(name, 6, 56);
        nameImage = await document.embedPng(canvas.toDataURL());
    }

    function write(page, value, x, y, size = 11, font = regular, color = ink) {
        page.drawText(String(value), { x, y, size, font, color });
    }

    function rule(page, y) {
        page.drawLine({ start: { x: left, y }, end: { x: right, y }, color: line, thickness: 0.6 });
    }

    function addPage(title, number) {
        const page = document.addPage(pageSize);
        write(page, "SHAPE Spiritual Gifts Inventory", left, 739, 11, bold, green);
        if (nameImage) {
            const { width, height } = nameImage.scaleToFit(nameWidth, 20);
            page.drawImage(nameImage, { x: right - width, y: 744 - height / 2, width, height });
        } else if (name) {
            const size = Math.min(12, nameWidth / bold.widthOfTextAtSize(name, 1));
            write(page, name, right - bold.widthOfTextAtSize(name, size), 739, size, bold);
        } else {
            write(page, "Name", 330, 739, 10, bold, green);
            page.drawLine({ start: { x: 365, y: 737 }, end: { x: right, y: 737 }, color: muted, thickness: 0.6 });
        }
        write(page, title, left, 704, 27, bold);
        rule(page, 54);
        write(page, "SHAPE  |  Inventory results", left, 36, 9, regular, muted);
        write(page, number + " / 2", 540, 36, 9, regular, muted);
        return page;
    }

    const ranked = addPage("Ranked gifts", 1);
    write(ranked, "Exported " + formatExportTimestamp(exportedAt), left, 679, 10, regular, muted);
    if (showCoverage) {
        write(ranked, "Scores summarize self-reported evidence. Coverage counts assessable answers.", left, 658, 10);
        write(ranked, "A skipped question leaves a gift unscored. Four unsure answers are shown as Unexplored.", left, 643, 10);
    } else if (weighted) {
        write(ranked, "The evidence score combines the experience total, interest, and reported feedback.", left, 658, 10);
        write(ranked, "All four ratings are needed. Use the scores as a starting point for group discussion.", left, 643, 10);
    } else {
        write(ranked, "This saved result uses the earlier score based on two experience ratings.", left, 658, 10);
        write(ranked, "Interest and feedback are shown separately.", left, 643, 10);
    }

    let columns = [56, 98, 317, 412, 490];
    let headers = ["Rank", "Gift", "Score / 8", "Interest / 4", "Feedback / 4"];
    if (showCoverage) {
        columns = [56, 88, 225, 292, 353, 443, 500];
        headers = ["Rank", "Gift", "Score / 100", "Coverage", "Experience 1, 2", "Interest / 5", "Feedback / 5"];
    } else if (weighted) {
        columns = [56, 90, 251, 323, 421, 489];
        headers = ["Rank", "Gift", "Score / 100", "Experience", "Interest / 4", "Feedback / 4"];
    }
    ranked.drawRectangle({ x: left, y: 605, width: right - left, height: 25, color: pale });
    headers.forEach((label, i) => {
        write(ranked, label, columns[i], 614, 10, bold, green);
    });
    const families = pilot.rankResults(categories, version);
    const compactRating = rating => rating.replace(/ \/ [45]$/, "").replace(/^Unsure or .+$/, "Unsure");
    families.forEach((family, i) => {
        const y = 588 - i * 20;
        const values = [family.rank ?? "-", family.name, pilot.formatFamilyScore(family, version)];
        if (showCoverage) {
            values.push(pilot.formatCoverage(family.coverage), family.experience.map(compactRating).join(", "));
        } else if (weighted) {
            values.push(pilot.formatExperience(family.experience));
        }
        values.push(compactRating(family.interest), compactRating(family.feedback));
        values.forEach((value, j) => write(ranked, value, columns[j], y, 10, j === 1 ? bold : regular));
        rule(ranked, y - 7);
    });
    const details = families.flatMap(family => family.details).filter(detail => detail.includes(" — "));
    details.forEach((detail, i) => write(ranked, detail.replace(" — ", " - "), left, 113 - i * 15, 10, regular, muted));

    const grouped = addPage("Gifts by category", 2);
    if (showCoverage) {
        write(grouped, "Each average uses gifts that have a score and assessable evidence.", left, 679, 10);
        write(grouped, "Coverage counts assessable answers across the whole category.", left, 664, 10);
    } else {
        write(grouped, "Each average uses only gift scores above zero. The count shows how many gifts contributed.", left, 679, 10);
    }

    const center = { x: 304, y: 486 };
    const radius = 133;
    function point(index, value) {
        const angle = Math.PI / 2 - index * 2 * Math.PI / categories.length;
        return { x: center.x + Math.cos(angle) * radius * value / maxScore, y: center.y + Math.sin(angle) * radius * value / maxScore };
    }
    [0.25, 0.5, 0.75, 1].map(fraction => maxScore * fraction).forEach(value => {
        categories.forEach((_, index) => grouped.drawLine({
            start: point(index, value), end: point((index + 1) % categories.length, value), color: line, thickness: 0.65
        }));
        const tick = point(0, value);
        write(grouped, value, tick.x + 6, tick.y - 9, 8, regular, muted);
    });
    categories.forEach((category, i) => {
        grouped.drawLine({ start: center, end: point(i, maxScore), color: line, thickness: 0.65 });
        const label = String(i + 1);
        const tip = point(i, 1.15625 * maxScore);
        write(grouped, label, tip.x - bold.widthOfTextAtSize(label, 11) / 2, tip.y - 4, 11, bold, green);
        if (category.average === null) return;
        const current = point(i, category.average);
        grouped.drawCircle({ ...current, size: 3.1, color: green });
        const next = categories[(i + 1) % categories.length];
        if (next.average !== null) {
            grouped.drawLine({ start: current, end: point(i + 1, next.average), color: green, thickness: 1.75 });
        }
    });
    if (categories.every(category => category.average === null)) {
        const empty = showCoverage ? "A category appears on the chart once it has a scored gift with assessable evidence."
            : "A category appears on the chart once it has a gift score above zero.";
        write(grouped, empty, left, 324, 10, regular, muted);
    }

    grouped.drawRectangle({ x: left, y: 271, width: right - left, height: 28, color: pale });
    write(grouped, "Category", 98, 281, 11, bold, green);
    write(grouped, "Gifts included", 340, 281, 11, bold, green);
    if (showCoverage) write(grouped, "Coverage", 423, 281, 11, bold, green);
    const averageColumn = showCoverage ? 490 : 440;
    write(grouped, "Average / " + maxScore, averageColumn, 281, 11, bold, green);
    categories.forEach((category, i) => {
        const y = 251 - i * 40;
        write(grouped, i + 1, 57, y, 11, bold, green);
        write(grouped, category.name, 98, y, 11, bold);
        write(grouped, category.includedCount + " of " + category.families.length, 340, y, 11);
        if (showCoverage) write(grouped, pilot.formatCoverage(category.coverage), 423, y, 11);
        write(grouped, category.average === null ? "Unavailable" : category.average.toFixed(1), averageColumn, y, 11);
        write(grouped, category.families.map(gift => gift.name).join(", "), 98, y - 14, 9, regular, muted);
        rule(grouped, y - 23);
    });
    return document.save();
}

export async function downloadResultsPdf(result) {
    const exportedAt = new Date();
    const timestamp = formatExportTimestamp(exportedAt).replace(" ", "_").replaceAll(":", "-");
    const bytes = await generateResultsPdf(result, exportedAt);
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const link = window.document.createElement("a");
    link.href = url;
    link.download = "shape-results-" + timestamp + ".pdf";
    window.document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
