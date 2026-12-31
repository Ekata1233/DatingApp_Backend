import { ageScore, ambitionScore, intentionScore, buildAnswerMap, communicationScore, communityScore, degreeScore, dietScore, drinkScore, educationScore, employmentTypeScore, experienceScore, familyProfileScore, genderPreferenceScore, getAnswerValues, graduationYearScore, heightScore, languageScore, loveLanguageScore, multiSelectScore, occupationScore, orientationScore, petScore, religionScore, salaryScore, smokeScore, workoutScore, zodiacScore } from "./matchScore";

const INTEREST_KEYS = [
    "Entertainment_&_Music",
    "travel_&_outings",
    "Food_&_Dining",
    "Fitness_&_Sports",
    "Lifestyle_&_Social",
    "creativity",
    "Personal_Interests_&_Growth",
    "vip",
    "Business",
];

const MIN_INTEREST_CATEGORIES = 3;
const MAX_SCORE = 186;

function interestScore(me: any, user: any, bothHaveVip: boolean) {
    let total = 0;
    let comparable = 0;
    for (const key of INTEREST_KEYS) {
        if (key === "vip" && !bothHaveVip) continue;
        const similarity = multiSelectScore(
            getAnswerValues(me.answer ?? [], key),
            getAnswerValues(user.answer ?? [], key)
        );
        if (similarity === null) continue;
        total += similarity;
        comparable++;
    }
    return 65 * total / Math.max(MIN_INTEREST_CATEGORIES, comparable);
}

export function calculateMatchScore(me: any, user: any, bothHaveVip = false) {
    const a = buildAnswerMap(me.answer ?? []);
    const b = buildAnswerMap(user.answer ?? []);
    const mine = me.eduWork;
    const theirs = user.eduWork;

    // Preserve relative weights within education and career.
    const career =
        graduationYearScore(mine?.graduationYear, theirs?.graduationYear) +
        educationScore(mine?.highestEdu, theirs?.highestEdu) +
        degreeScore(mine?.degree, theirs?.degree) +
        employmentTypeScore(mine?.employmentTypeId, theirs?.employmentTypeId) +
        experienceScore(mine?.experienceId, theirs?.experienceId) +
        ambitionScore(mine?.ambitionId, theirs?.ambitionId) +
        salaryScore(mine?.salaryRangeId, theirs?.salaryRangeId) +
        occupationScore(a.occupation, b.occupation);

    // Each habit has a four-point maximum.
    const lifestyle = (4 / 3) * (
        drinkScore(a.drinking, b.drinking) +
        smokeScore(a.smoking, b.smoking) +
        workoutScore(a.workout, b.workout) +
        petScore(a.pets, b.pets) +
        dietScore(a.diet, b.diet)
    ) + (a.sleep && a.sleep === b.sleep ? 4 : 0)
      + (a.travel && a.travel === b.travel ? 4 : 0);

    const communication = (8 / 5) * (
        communicationScore(a.communication_style, b.communication_style) +
        loveLanguageScore(a.love_language, b.love_language)
    );

    const score =
        career * 15 / 29 + lifestyle + communication +
        genderPreferenceScore(me.gender, me.profile?.interested_in,
            user.gender, user.profile?.interested_in) +
        orientationScore(me.profile?.sexual_orientation, user.profile?.sexual_orientation) +
        ageScore(me.birth_date, user.birth_date) +
        heightScore(me.height, user.height) +
        religionScore(me.profile?.religionId, user.profile?.religionId) +
        communityScore(me.profile?.communityId, user.profile?.communityId) +
        familyProfileScore(me.familyProfile, user.familyProfile) +
        zodiacScore(a.star_sign, b.star_sign) +
        interestScore(me, user, bothHaveVip) +
        languageScore(
            me.profile?.languages?.map((l: any) => l.language?.name) ?? [],
            user.profile?.languages?.map((l: any) => l.language?.name) ?? []
        ) +
        intentionScore(me.intentionId, user.intentionId);

    return {
        score: Math.round(score * 100) / 100,
        percentage: Math.max(0, Math.min(100, Math.round(score / MAX_SCORE * 100))),
    };
}
