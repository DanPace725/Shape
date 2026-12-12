(function (root) {
    "use strict";

    // Item IDs match the original paper scoring key. questionOrder sets the digital sequence.
    const questionText = {
        1: "When your group didn’t know how things would turn out, how often did you share why you trusted God?",
        2: "How often did you help start a faith community or ministry somewhere new?",
        3: "How much would you like to share your faith through music, art, or stories?",
        4: "How often did you fix something others depended on?",
        5: "When someone faced a hard choice, how often did you help them see how it might affect others?",
        6: "How much would you like to take on tasks that help someone else do their part?",
        7: "How often did you help a group decide what to do next when people were unsure?",
        8: "How often did you share something about faith using a song, picture, or story you made or adapted?",
        9: "How much would you like to talk about Jesus with people who are curious about faith?",
        10: "When someone thought God was guiding them, how often did you help them see whether it fit with the Bible?",
        11: "How often did you set up a way for a team to track what still needed doing?",
        12: "How much would you like to pray regularly for people and their needs?",
        13: "When someone you knew was hurting, how often did you find a practical way to care for them?",
        14: "How often did you use something creative to help a group respond to God?",
        15: "How much would you like to join a team sent to help start a faith community in a new area?",
        16: "When someone told you they felt discouraged, how often did you offer a few words of support?",
        17: "How often did you build or change something to fit what people needed?",
        18: "How much would you like to explain ideas so people can use them?",
        19: "When someone showed interest in Jesus, how often did you suggest a way they could learn more?",
        20: "How often did you help someone facing a hard choice find a next step that fit their faith?",
        21: "How much would you like to point out connections that others might have missed?",
        22: "How often did you help people in a new faith community take the lead in its work?",
        23: "How often did you change how a group did things so someone could join in?",
        24: "How much would you like to look for ways to share what you have?",
        25: "When people disagreed about whether something was from God, how often did you help them consider what happened and how it turned out?",
        26: "How often did you explain what the good news of Jesus means to you when someone new to Christianity asked about your faith?",
        27: "How much would you like to work out the details so a group can get things done?",
        28: "How often did you work with someone who needed help finishing a task?",
        29: "How often did you keep praying for a need that didn’t go away quickly?",
        30: "How much would you like to make or fix things that people need?",
        31: "How often did you explain a Bible passage or a Christian belief to someone step by step?",
        32: "How often did you share something you had when it could meet someone’s need?",
        33: "How much would you like to help a group decide what to do and follow through?",
        34: "How often did you help set up, clean, or tidy a space people shared?",
        35: "How often did you help a group understand a situation by pointing out a detail it had missed?",
        36: "How much would you like to give someone ongoing support as they grow in faith?",
        37: "If someone was still confused, how often did you explain it another way or try a different example?",
        38: "How often did you act on your faith when you didn’t know what would happen next?",
        39: "How much would you like to help people think through tough decisions?",
        40: "When someone shared a need with you, how often did you pray about it?",
        41: "When someone hesitated to act on a choice, how often did you remind them why they made it?",
        42: "How much would you like to help others take a step in faith when they feel unsure?",
        43: "How often did you check back in with someone who was still having a hard time?",
        44: "How often did you help a group work out who would do each task?",
        45: "How much would you like to offer words that help people keep going?",
        46: "How often did you stay in touch with someone going through a change in their life with God?",
        47: "How often did you point out a connection others hadn’t noticed while studying a Bible passage together?",
        48: "How much would you like to help people feel welcome when they arrive?",
        49: "When you had extra to share, how often did you set some aside for future needs?",
        50: "How often did you remind a group of its goal when the work slowed down?",
        51: "How much would you like to help people think through what they sense God is saying or doing?",
        52: "How often did you point someone you were supporting to a new habit or a trusted person to help their faith grow?",
        53: "How often did you help someone new get settled and join in?",
        54: "How much would you like to spend time with people who are struggling?",
        55: "How often did you feel God might be giving you something to say to help others find hope or see what needed to change?",
        56: "How often did you share what you thought a message spoken in tongues meant?",
        57: "How often were you part of an event that made you wonder if God had acted in an unusual way?",
        58: "How often has someone told you they felt better or recovered after you prayed with them?",
        59: "During prayer or worship, how often did you speak in a way that you or others understood as speaking in tongues?",
        60: "How often did you have a dream or vision that made you wonder if it had a spiritual meaning?",
        61: "How often did you share with others something you sensed God might be prompting you to say?",
        62: "How much would you like to share words you sense God may be prompting, so others can weigh them?",
        63: "How often did you share a dream or vision with others so you could pray together about what it might mean?",
        64: "How much would you like to bring dreams or visions to others for prayer and reflection?",
        65: "When someone was sick or injured, how often did you pray with them for healing?",
        66: "How often did you join others in praying for someone’s healing, for example by laying on hands or anointing with oil?",
        67: "How much would you like to pray with people who are sick or injured?",
        68: "When a situation seemed beyond what people could do, how often did you pray or act expecting that God might work in an unusual way?",
        69: "How much would you like to pray and act with others in situations that seem beyond what people can do?",
        70: "How much would you like to take part in speaking in tongues or interpreting tongues during prayer or worship?",
        71: "How often has someone told you that your advice helped them find a good way forward?",
        72: "How often has someone told you that a connection or detail you pointed out helped them understand something?",
        73: "How often has someone asked you to help them weigh whether something was from God?",
        74: "How often has someone told you that a dream or vision you shared was meaningful or helpful to them?",
        75: "How often has someone told you that something you shared as possibly from God helped them find hope or see what needed to change?",
        76: "How often has someone told you that your explanation helped them understand the Bible or the faith?",
        77: "How often has someone told you that your words helped them keep going?",
        78: "How often has someone told you that talking with you helped them understand or consider Jesus?",
        79: "How often has someone told you that something creative you made or shared helped them connect with God?",
        80: "How often have people asked you to make, fix, or adapt something they needed?",
        81: "How often have people asked you to organize a task, event, or team?",
        82: "How often have people looked to you to help a group decide what to do next?",
        83: "How often have people asked you to help start or strengthen a ministry or faith community?",
        84: "How often has someone told you that your ongoing support helped them grow in faith?",
        85: "How often has someone told you that your help made it possible for them to do their part?",
        86: "How often has someone told you that something you gave met a real need?",
        87: "How often has someone who was struggling told you that your care made a difference?",
        88: "How often has someone told you that you helped them feel welcome or included?",
        89: "How often have people asked you to keep praying for them or for a need?",
        90: "How often has someone told you that your trust in God helped them act with trust too?",
        91: "How often has someone told you that something you prayed for or did seemed to them like an unusual act of God?",
        92: "How often has someone told you that a message in tongues you spoke or interpreted helped them?"
    };

    const questionOrder = [
        1, 3, 2, 71, 4, 6, 5, 78, 7, 9, 55, 85,
        8, 62, 10, 91, 61, 12, 11, 76, 13, 15, 14, 83,
        56, 18, 16, 90, 17, 64, 19, 74, 20, 21, 63, 81,
        22, 24, 23, 72, 57, 27, 25, 88, 26, 30, 28, 79,
        29, 67, 31, 86, 65, 33, 32, 92, 34, 36, 35, 77,
        37, 39, 38, 84, 40, 69, 41, 58, 59, 42, 66, 75,
        43, 45, 44, 82, 46, 48, 47, 89, 60, 51, 49, 73,
        50, 70, 68, 80, 52, 54, 53, 87
    ];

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
    const legacyChoices = {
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
    const choices = Object.fromEntries(Object.entries(legacyChoices).map(([type, options]) =>
        [type, options.map(([, label], index) => [String(index), label])]
    ));
    const legacyMaxRating = 4;
    const maxRating = 5;
    const scoringVersion = 3;
    const maxScore = 100;
    const evidencePenalties = { interestPercent: 5, feedbackPercent: 15 };

    function scoreLimit(version) {
        return version === 1 ? 2 * legacyMaxRating : maxScore;
    }

    function formatScore(score) {
        return score === null ? "Incomplete" : String(Number(score.toFixed(2)));
    }

    function formatFamilyScore(family, version) {
        if (version >= 3 && family.score === null) return "Skipped";
        if (version >= 3 && family.score === 0) return "Unexplored";
        return formatScore(family.score);
    }

    function formatCoverage({ assessableCount, itemCount }) {
        return assessableCount + " of " + itemCount;
    }

    function upgradeV2Answer(value) {
        if (value === "unsure") return "0";
        const rating = numericRating(value, legacyMaxRating);
        return rating === null ? undefined : String(rating + 1);
    }

    const itemTypes = new Map();
    for (const { families } of groups) {
        for (const family of families) {
            for (const item of family.frequency) itemTypes.set(item, "frequency");
            itemTypes.set(family.interest, "interest");
            itemTypes.set(family.feedback, "feedback");
        }
    }

    function answerLabel(options, type, value) {
        return options[type].find(([code]) => code === value)?.[1] ?? "Skipped";
    }

    function numericRating(value, ratingLimit) {
        return typeof value === "string" && /^[0-5]$/.test(value) && Number(value) <= ratingLimit
            ? Number(value) : null;
    }

    function displayRating(options, type, value, rating, ratingLimit) {
        if (rating === null || (rating === 0 && options === choices)) return answerLabel(options, type, value);
        return rating + " / " + ratingLimit;
    }

    function formatExperience(experience = []) {
        const [first, second] = experience.map(answer => numericRating(answer.split(" / ")[0], legacyMaxRating));
        return first == null || second == null ? "Incomplete" : (first + second) + " / " + (2 * legacyMaxRating);
    }

    function evidenceScore(first, second, interest, feedback, penalties = evidencePenalties, ratingLimit = maxRating) {
        if (![first, second, interest, feedback].every(rating =>
            Number.isInteger(rating) && rating >= 0 && rating <= ratingLimit
        )) return null;
        const base = maxScore * (first + second + interest + feedback) / (4 * ratingLimit);
        // Express the percentage multiplier as a fraction so equal scores tie exactly.
        const scale = 100 * ratingLimit;
        const deduction = penalties.interestPercent * (ratingLimit - interest)
            + penalties.feedbackPercent * (ratingLimit - feedback);
        return base * (scale - deduction) / scale;
    }

    function scoreFamily(family, answers, version) {
        const reservedZero = version >= 3;
        const options = reservedZero ? choices : legacyChoices;
        const ratingLimit = reservedZero ? maxRating : legacyMaxRating;
        const items = [...family.frequency, family.interest, family.feedback];
        const values = items.map(item => answers.get("q" + item));
        const ratings = values.map(value => numericRating(value, ratingLimit));
        const score = evidenceScore(...ratings, evidencePenalties, ratingLimit);
        const [first, second, interest, feedback] = items.map((item, index) =>
            displayRating(options, itemTypes.get(item), values[index], ratings[index], ratingLimit)
        );
        const details = family.detail ? [family.detail] : [];
        if (family.frequencyLabels) {
            for (const item of family.frequency) {
                const answer = answerLabel(options, "frequency", answers.get("q" + item));
                details.push(family.frequencyLabels[item] + " — " + answer);
            }
        }
        const result = { name: family.name, score, experience: [first, second], interest, feedback, details };
        if (reservedZero) {
            result.coverage = { assessableCount: ratings.filter(rating => rating > 0).length, itemCount: ratings.length };
        }
        return result;
    }

    function summarizeCategory(name, families, version) {
        const included = families.filter(family => family.score > 0);
        const scoreSum = included.reduce((sum, family) => sum + family.score, 0);
        const includedCount = included.length;
        const result = { name, families, average: includedCount ? scoreSum / includedCount : null, includedCount };
        if (version >= 3) {
            result.coverage = families.reduce((total, { coverage }) => ({
                assessableCount: total.assessableCount + coverage.assessableCount,
                itemCount: total.itemCount + coverage.itemCount
            }), { assessableCount: 0, itemCount: 0 });
        }
        return result;
    }

    function calculateCategories(answers, version = scoringVersion) {
        return groups.map(({ name, families }) =>
            summarizeCategory(name, families.map(family => scoreFamily(family, answers, version)), version)
        );
    }

    function regroupSavedCategories(categories, version) {
        const savedFamilies = new Map(categories.flatMap(category => category.families.map(family => [family.name, family])));
        return groups.map(({ name, families }) =>
            summarizeCategory(name, families.map(family => savedFamilies.get(family.name)).filter(Boolean), version)
        );
    }

    function rankResults(categories, version = scoringVersion) {
        const sorted = categories.flatMap(category => category.families).sort((left, right) =>
            (right.score ?? -1) - (left.score ?? -1) || left.name.localeCompare(right.name)
        );
        let rank = 0;
        let previousScore = null;
        return sorted.map((family, index) => {
            if (family.score === null || (version >= 3 && family.score === 0)) return family;
            if (family.score !== previousScore) rank = index + 1;
            previousScore = family.score;
            return { ...family, rank };
        });
    }

    const pilot = {
        questionText, questionOrder, groups, choices, legacyChoices, itemTypes, maxRating, scoringVersion,
        scoreLimit, formatScore, formatFamilyScore, formatCoverage, formatExperience, upgradeV2Answer,
        evidenceScore, calculateCategories, regroupSavedCategories, rankResults
    };
    if (typeof module === "object" && module.exports) module.exports = pilot;
    else root.ShapePilot = pilot;
})(globalThis);
