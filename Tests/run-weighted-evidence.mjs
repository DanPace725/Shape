import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import pilot from "../pilot-results.js";

// Ratings are ordered as experience 1, experience 2, interest, and feedback.
// A null response represents a skipped question.
const mocks = [
    {
        file: "01-feedback-weight",
        title: "Feedback carries more weight than interest",
        purpose: "Compare gifts with identical experience. Swap the interest and feedback ratings to isolate the difference in weight.",
        defaults: [[2, 2, 2, 2]],
        ratings: {
            "Wisdom": [4, 4, 0, 4],
            "Knowledge": [4, 4, 4, 0],
            "Discernment": [4, 4, 0, 0],
            "Dreams and Visions": [4, 4, 4, 4]
        },
        scores: { "Wisdom": 71.25, "Knowledge": 63.75, "Discernment": 40, "Dreams and Visions": 100 },
        note: "Wisdom and Knowledge both start at 75. High feedback with zero interest yields 71.25. High interest with zero feedback yields 63.75."
    },
    {
        file: "02-ranking-change",
        title: "Mixed answers change the ranking",
        purpose: "Use different response patterns across the five categories. Compare a gift with mixed experience and strong feedback with a gift with more experience and no reported affirmation.",
        defaults: [[3, 2, 3, 2], [2, 3, 4, 2], [3, 3, 2, 2], [3, 4, 3, 3], [1, 2, 2, 1]],
        ratings: {
            "Teaching": [2, 3, 3, 4],
            "Leadership": [4, 4, 4, 0],
            "Mercy": [3, 4, 4, 4],
            "Intercession": [3, 2, 4, 3]
        },
        scores: { "Teaching": 74.0625, "Leadership": 63.75, "Mercy": 93.75, "Intercession": 72.1875 },
        ranks: { "Teaching": 5, "Leadership": 7, "Mercy": 1 },
        note: "Teaching has five experience points and ranks ahead of Leadership, which has eight. Mercy leads this mock at 93.75."
    },
    {
        file: "03-unknown-and-zero",
        title: "Unknown, skipped, and zero answers",
        purpose: "Leave most questions blank and enter explicit zero or unsure answers where appropriate. Check both the individual scores and the effect on category averages.",
        defaults: [[null, null, null, null]],
        ratings: {
            "Wisdom": [3, 3, 3, "unsure"],
            "Knowledge": [3, 3, 3, 3],
            "Discernment": ["unsure", 3, 3, 3],
            "Teaching": [4, 4, "unsure", 4],
            "Giving": [3, null, 3, 3],
            "Faith": [0, 0, 0, 0],
            "Healing": [4, 4, 0, 0]
        },
        scores: { "Wisdom": null, "Knowledge": 71.25, "Discernment": null, "Teaching": null, "Giving": null, "Faith": 0, "Healing": 40 },
        averages: { "Perception and Understanding": 71.25, "Care, Support and Provision": null, "Empowerment and Manifestation": 40 },
        note: "Faith keeps its score of zero in the rankings. Healing’s 40 is the only positive score in its category, so the category average is 40 with 1 of 3 gifts included."
    },
    {
        file: "04-exact-ties",
        title: "Equal scores share a rank",
        purpose: "Use different response patterns that arrive at the same composite score, followed by a lower score.",
        defaults: [[2, 2, 2, 2]],
        ratings: {
            "Encouragement": [4, 4, 0, 4],
            "Hospitality": [3, 3, 3, 3],
            "Giving": [4, 4, 4, 0]
        },
        scores: { "Encouragement": 71.25, "Hospitality": 71.25, "Giving": 63.75 },
        ranks: { "Encouragement": 1, "Hospitality": 1, "Giving": 3 },
        note: "Encouragement and Hospitality share first place at 71.25. Giving follows in third place."
    },
    {
        file: "05-score-limits",
        title: "Score limits and nearby low scores",
        purpose: "Fill every question. Check both ends of the scale and compare the effect of one point of interest with one point of feedback.",
        defaults: [[4, 4, 4, 4], [1, 1, 1, 1], [2, 2, 2, 2], [0, 0, 0, 0], [0, 0, 0, 0]],
        ratings: {
            "Faith": [0, 0, 0, 1],
            "Healing": [0, 0, 1, 0]
        },
        scores: { "Wisdom": 100, "Faith": 5.234375, "Healing": 5.078125, "Tongues and Interpretation": 0 },
        averages: { "Perception and Understanding": 100, "Care, Support and Provision": null, "Empowerment and Manifestation": 5.15625 },
        note: "A full category can average 100. A category with all zeros has no average. Faith displays 5.23 and Healing displays 5.08, with Faith ranked higher."
    }
];

function calculateMock(mock, version) {
    const answers = new Map();
    const rawByGift = new Map();
    pilot.groups.forEach(({ families }, index) => {
        for (const gift of families) {
            const ratings = mock.ratings[gift.name] ?? mock.defaults[index % mock.defaults.length];
            rawByGift.set(gift.name, ratings);
            [...gift.frequency, gift.interest, gift.feedback].forEach((item, position) => {
                const rating = ratings[position];
                if (rating !== null) answers.set("q" + item, String(rating));
            });
        }
    });

    const categories = pilot.calculateCategories(answers, version);
    return { answers, rawByGift, categories, ranked: pilot.rankResults(categories, version) };
}

function runMock(mock) {
    const { answers, rawByGift, categories, ranked } = calculateMock(mock, 2);
    const byName = new Map(ranked.map(gift => [gift.name, gift]));
    for (const [name, expected] of Object.entries(mock.scores)) assert.equal(byName.get(name).score, expected, name);
    for (const [name, expected] of Object.entries(mock.ranks ?? {})) assert.equal(byName.get(name).rank, expected, name);
    for (const [name, expected] of Object.entries(mock.averages ?? {})) {
        assert.equal(categories.find(category => category.name === name).average, expected, name);
    }
    assert.equal(ranked.length, 22);

    const scored = ranked.filter(gift => gift.score !== null);
    const text = [
        `# ${mock.title}`,
        "",
        mock.purpose,
        "",
        `**Passed.** ${mock.note}`,
        "",
        `${answers.size} of ${pilot.questionOrder.length} questions answered. ${scored.length} of ${ranked.length} gifts scored. Scores are out of 100. Ratings are out of 4.`,
        "",
        "| Category | Average / 100 | Gifts included |",
        "| --- | ---: | ---: |",
        ...categories.map(category => {
            const average = category.average === null ? "Unavailable" : category.average.toFixed(1);
            return `| ${category.name} | ${average} | ${category.includedCount} / ${category.families.length} |`;
        }),
        "",
        "| Rank | Gift | Evidence score | Experience 1 | Experience 2 | Interest | Feedback |",
        "| ---: | --- | ---: | ---: | ---: | ---: | ---: |",
        ...ranked.map(gift => {
            const ratings = rawByGift.get(gift.name).map(value => value ?? "Skipped");
            return `| ${gift.rank ?? "—"} | ${gift.name} | ${pilot.formatScore(gift.score)} | ${ratings.join(" | ")} |`;
        }),
        ""
    ].join("\n");
    return { mock, text, scored, answered: answers.size };
}

// Check every complete input tuple against the Clyp's fractional formula.
for (let first = 0; first <= 4; first++) {
    for (let second = 0; second <= 4; second++) {
        for (let interest = 0; interest <= 4; interest++) {
            for (let feedback = 0; feedback <= 4; feedback++) {
                const expected = 6.25 * (first + second + interest + feedback)
                    * (1 - 0.05 * (1 - interest / 4) - 0.15 * (1 - feedback / 4));
                const actual = pilot.evidenceScore(first, second, interest, feedback, undefined, 4);
                assert.ok(actual >= 0 && actual <= 100 && Math.abs(actual - expected) < 1e-10);
            }
        }
    }
}
assert.equal(pilot.evidenceScore(4, 4, 0, 0, { interestPercent: 0, feedbackPercent: 0 }, 4), 50);

const teaching = new Map([["q31", "4"], ["q37", "4"], ["q18", "4"], ["q76", "4"]]);
const currentCategories = pilot.calculateCategories(teaching, 2);
const savedCategories = structuredClone(currentCategories);
const [, savedCommunication, savedCoordination] = savedCategories;
savedCommunication.families.push(savedCoordination.families.pop());
savedCategories.at(-1).families.push({ name: "Powerful Deeds", score: 100 });
savedCommunication.average = 100;
savedCoordination.average = null;
assert.deepEqual(pilot.regroupSavedCategories(savedCategories, 2), currentCategories);
assert.equal(currentCategories[1].average, null);
assert.equal(currentCategories[2].average, 100);
assert.equal(currentCategories[2].includedCount, 1);
assert.deepEqual(currentCategories.map(category => category.families.length), [4, 5, 5, 5, 3]);

const wisdom = pilot.groups[0].families[0];
const wisdomItems = [...wisdom.frequency, wisdom.interest, wisdom.feedback];
for (let first = 0; first <= 5; first++) {
    for (let second = 0; second <= 5; second++) {
        for (let interest = 0; interest <= 5; interest++) {
            for (let feedback = 0; feedback <= 5; feedback++) {
                const tuple = [first, second, interest, feedback];
                const answers = new Map(wisdomItems.map((item, i) => ["q" + item, String(tuple[i])]));
                const gift = pilot.calculateCategories(answers)[0].families[0];
                const expected = 5 * (first + second + interest + feedback) * (0.8 + 0.01 * interest + 0.03 * feedback);
                assert.ok(gift.score >= 0 && gift.score <= 100 && Math.abs(gift.score - expected) < 1e-10);
                assert.deepEqual(gift.coverage, { assessableCount: tuple.filter(rating => rating > 0).length, itemCount: 4 });
            }
        }
    }
}

const workedExamples = [
    [[5, 5, 5, 5], 100], [[4, 4, 4, 4], 76.8], [[5, 5, 1, 5], 76.8],
    [[5, 5, 0, 5], 71.25], [[5, 5, 5, 1], 70.4], [[5, 5, 5, 0], 63.75],
    [[3, 3, 3, 3], 55.2], [[0, 0, 5, 5], 50], [[5, 5, 0, 0], 40],
    [[0, 0, 5, 0], 21.25], [[1, 1, 1, 1], 16.8], [[0, 0, 0, 0], 0]
];
for (const [ratings, expected] of workedExamples) {
    assert.equal(pilot.evidenceScore(...ratings), expected);
}
assert.equal(pilot.evidenceScore(5, 5, 0, 0, { interestPercent: 0, feedbackPercent: 0 }), 50);
for (const missing of [null, undefined, -1, 6, "0"]) {
    assert.equal(pilot.evidenceScore(5, 5, 5, missing), null);
}

const v3 = calculateMock({
    defaults: [[null, null, null, null]],
    ratings: {
        "Wisdom": [4, 4, 4, 4],
        "Knowledge": [5, 5, 1, 5],
        "Discernment": [5, 5, 5, 0],
        "Dreams and Visions": [0, 0, 0, 0],
        "Faith": [5, 5, 5, null],
        "Healing": [1, 1, 1, 1],
        "Tongues and Interpretation": [0, 0, 1, 0]
    }
}, 3);
const [perception, , , care, empowerment] = v3.categories;
assert.equal(perception.includedCount, 3);
assert.equal(perception.average, (76.8 + 76.8 + 63.75) / 3);
assert.deepEqual(perception.coverage, { assessableCount: 11, itemCount: 16 });
assert.equal(care.average, null);
assert.equal(empowerment.includedCount, 2);
assert.deepEqual(empowerment.coverage, { assessableCount: 8, itemCount: 12 });
assert.deepEqual(v3.ranked.slice(0, 5).map(({ name, rank }) => [name, rank]), [
    ["Knowledge", 1], ["Wisdom", 1], ["Discernment", 3], ["Healing", 4], ["Tongues and Interpretation", 5]
]);
assert.equal(v3.ranked.find(gift => gift.name === "Discernment").feedback, "Unsure or no feedback");
assert.equal(v3.ranked.find(gift => gift.name === "Healing").feedback, "1 / 5");
const unexplored = v3.ranked.find(gift => gift.name === "Dreams and Visions");
assert.equal(unexplored.rank, undefined);
assert.equal(unexplored.score, 0);
assert.equal(pilot.formatFamilyScore(unexplored, 3), "Unexplored");
const skipped = v3.ranked.find(gift => gift.name === "Faith");
assert.equal(skipped.rank, undefined);
assert.equal(skipped.score, null);
assert.equal(pilot.formatFamilyScore(skipped, 3), "Skipped");
assert.deepEqual(pilot.regroupSavedCategories(JSON.parse(JSON.stringify(v3.categories)), 3), v3.categories);

const allUnsure = pilot.calculateCategories(new Map(pilot.questionOrder.map(item => ["q" + item, "0"])));
assert.ok(allUnsure.every(category => category.average === null && category.includedCount === 0
    && category.coverage.assessableCount === 0));
assert.ok(pilot.rankResults(allUnsure).every(gift => gift.rank === undefined && gift.score === 0));

assert.deepEqual(["unsure", "0", "1", "2", "3", "4", "", undefined].map(pilot.upgradeV2Answer),
    ["0", "1", "2", "3", "4", "5", undefined, undefined]);
assert.equal(pilot.scoreLimit(1), 8);
assert.equal(pilot.formatExperience(["4 / 4", "4 / 4"]), "8 / 8");

const report = mocks.map(runMock);
const overview = [
    "# Weighted evidence scoring mock tests",
    "",
    "Five synthetic assessments use the same scoring code as the SHAPE app. Category averages use scores above zero. Each report shows how many gifts contributed to each category average.",
    "",
    "| Mock assessment | Answers | Gifts scored | Check |",
    "| --- | ---: | ---: | --- |",
    ...report.map(({ mock, answered, scored }) => `| [${mock.title}](${mock.file}.md) | ${answered} / ${pilot.questionOrder.length} | ${scored.length} / ${pilot.groups.flatMap(group => group.families).length} | Passed |`),
    "",
    "The reports above verify version 2, including all 625 complete response combinations. The runner also verifies version 3 against all 1,296 complete response combinations and checks skipped and unsure answers, coverage, category averages, ties, and ranking. The weights are provisional. Scores describe current evidence reported by the participant and can guide discussion.",
    "",
    "To regenerate these reports, run `node Tests/run-weighted-evidence.mjs` from the repository root.",
    ""
].join("\n");

await Promise.all([
    writeFile(new URL("README.md", import.meta.url), overview),
    ...report.map(({ mock, text }) => writeFile(new URL(mock.file + ".md", import.meta.url), text))
]);
console.log("Passed version 2 regression checks and all 625 rating combinations. Passed version 3 coverage and ranking checks and all 1,296 rating combinations.");
