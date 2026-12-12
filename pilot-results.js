(function (root) {
    "use strict";

    const groups = [
        {
            name: "Perception and Understanding",
            families: [
                { name: "Wisdom", frequency: [5, 20], interest: 39, feedback: 71 },
                { name: "Knowledge", frequency: [35, 47], interest: 21, feedback: 72 },
                { name: "Discernment", frequency: [10, 25], interest: 51, feedback: 73 },
                { name: "Dreams and Visions", frequency: [60, 63], interest: 64, feedback: 74 }
            ]
        },
        {
            name: "Communication and Expression",
            families: [
                { name: "Prophecy", frequency: [55, 61], interest: 62, feedback: 75 },
                { name: "Encouragement", frequency: [16, 41], interest: 45, feedback: 77 },
                { name: "Evangelism", frequency: [19, 26], interest: 9, feedback: 78 },
                { name: "Creative Communication", frequency: [8, 14], interest: 3, feedback: 79 },
                { name: "Craftsmanship", frequency: [4, 17], interest: 30, feedback: 80 }
            ]
        },
        {
            name: "Coordination and Direction",
            families: [
                { name: "Administration", frequency: [11, 44], interest: 27, feedback: 81 },
                { name: "Leadership", frequency: [7, 50], interest: 33, feedback: 82 },
                { name: "Apostleship", detail: "Pioneering and sending", frequency: [2, 22], interest: 15, feedback: 83 },
                { name: "Shepherding", frequency: [46, 52], interest: 36, feedback: 84 },
                { name: "Teaching", frequency: [31, 37], interest: 18, feedback: 76 }
            ]
        },
        {
            name: "Care, Support and Provision",
            families: [
                { name: "Service and Helps", frequency: [28, 34], interest: 6, feedback: 85 },
                { name: "Giving", frequency: [32, 49], interest: 24, feedback: 86 },
                { name: "Mercy", frequency: [13, 43], interest: 54, feedback: 87 },
                { name: "Hospitality", frequency: [23, 53], interest: 48, feedback: 88 },
                { name: "Intercession", frequency: [29, 40], interest: 12, feedback: 89 }
            ]
        },
        {
            name: "Empowerment and Manifestation",
            families: [
                { name: "Faith", frequency: [1, 38], interest: 42, feedback: 90 },
                { name: "Healing", frequency: [65, 66], interest: 67, feedback: 58 },
                { name: "Powerful Deeds", frequency: [57, 68], interest: 69, feedback: 91 },
                {
                    name: "Tongues and Interpretation",
                    frequency: [59, 56], interest: 70, feedback: 92,
                    frequencyLabels: { 59: "Speaking in Tongues", 56: "Interpretation of Tongues" }
                }
            ]
        }
    ];

    const frequencyRatings = [
        ["0", "Never"],
        ["1", "Rarely"],
        ["2", "Sometimes"],
        ["3", "Often"],
        ["4", "Very often"]
    ];
    const choices = {
        frequency: [["unsure", "Unsure or no opportunity"], ...frequencyRatings],
        feedback: [["unsure", "Unsure or no feedback"], ...frequencyRatings],
        interest: [
            ["unsure", "Unsure"],
            ["0", "Not at all"],
            ["1", "A little"],
            ["2", "Somewhat"],
            ["3", "Quite a bit"],
            ["4", "Very much"]
        ]
    };
    const maxRating = 4;
    const scoringVersion = 2;
    const maxScore = 100;
    const evidencePenalties = { interestPercent: 5, feedbackPercent: 15 };

    function scoreLimit(version) {
        return version === 1 ? 2 * maxRating : maxScore;
    }

    function formatScore(score) {
        return score === null ? "Incomplete" : String(Number(score.toFixed(2)));
    }

    const itemTypes = new Map();
    for (const { families } of groups) {
        for (const family of families) {
            for (const item of family.frequency) itemTypes.set(item, "frequency");
            itemTypes.set(family.interest, "interest");
            itemTypes.set(family.feedback, "feedback");
        }
    }

    function answerLabel(type, value) {
        return choices[type].find(([code]) => code === value)?.[1] ?? "Skipped";
    }

    function numericRating(value) {
        return /^[0-4]$/.test(value) ? Number(value) : null;
    }

    function displayRating(type, value) {
        const rating = numericRating(value);
        return rating === null ? answerLabel(type, value) : rating + " / " + maxRating;
    }

    function formatExperience(experience = []) {
        const [first, second] = experience.map(answer => numericRating(answer.split(" / ")[0]));
        return first == null || second == null ? "Incomplete" : (first + second) + " / " + (2 * maxRating);
    }

    function evidenceScore(first, second, interest, feedback, penalties = evidencePenalties) {
        if ([first, second, interest, feedback].includes(null)) return null;
        const base = maxScore * (first + second + interest + feedback) / (4 * maxRating);
        // Express the percentage multiplier as a fraction so equal scores tie exactly.
        const scale = 100 * maxRating;
        const deduction = penalties.interestPercent * (maxRating - interest)
            + penalties.feedbackPercent * (maxRating - feedback);
        return base * (scale - deduction) / scale;
    }

    function scoreFamily(family, answers) {
        const experienceAnswers = family.frequency.map(item => answers.get("q" + item));
        const interestAnswer = answers.get("q" + family.interest);
        const feedbackAnswer = answers.get("q" + family.feedback);
        const [first, second] = experienceAnswers.map(numericRating);
        const score = evidenceScore(first, second, numericRating(interestAnswer), numericRating(feedbackAnswer));
        const experience = experienceAnswers.map(value => displayRating("frequency", value));
        const interest = displayRating("interest", interestAnswer);
        const feedback = displayRating("feedback", feedbackAnswer);
        const details = family.detail ? [family.detail] : [];
        if (family.frequencyLabels) {
            for (const item of family.frequency) {
                const answer = answerLabel("frequency", answers.get("q" + item));
                details.push(family.frequencyLabels[item] + " — " + answer);
            }
        }
        return { name: family.name, score, experience, interest, feedback, details };
    }

    function summarizeCategory(name, families) {
        const included = families.filter(family => family.score > 0);
        const scoreSum = included.reduce((sum, family) => sum + family.score, 0);
        const includedCount = included.length;
        return { name, families, average: includedCount ? scoreSum / includedCount : null, includedCount };
    }

    function calculateCategories(answers) {
        return groups.map(({ name, families }) => summarizeCategory(name, families.map(family => scoreFamily(family, answers))));
    }

    function regroupSavedCategories(categories) {
        const savedFamilies = new Map(categories.flatMap(category => category.families.map(family => [family.name, family])));
        return groups.map(({ name, families }) => summarizeCategory(name, families.map(family => savedFamilies.get(family.name)).filter(Boolean)));
    }

    function rankResults(categories) {
        const sorted = categories.flatMap(category => category.families).sort((left, right) =>
            (right.score ?? -1) - (left.score ?? -1) || left.name.localeCompare(right.name)
        );
        let rank = 0;
        let previousScore = null;
        return sorted.map((family, index) => {
            if (family.score === null) return family;
            if (family.score !== previousScore) rank = index + 1;
            previousScore = family.score;
            return { ...family, rank };
        });
    }

    const pilot = { groups, choices, itemTypes, maxRating, scoringVersion, scoreLimit, formatScore, formatExperience, evidenceScore, calculateCategories, regroupSavedCategories, rankResults };
    if (typeof module === "object" && module.exports) module.exports = pilot;
    else root.ShapePilot = pilot;
})(globalThis);
