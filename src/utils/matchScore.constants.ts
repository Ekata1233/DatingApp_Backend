import { ageScore, ambitionScore, bioScore, buildAnswerMap, communicationScore, communityScore, degreeScore, dietScore, exactAnswerScore, drinkScore, educationScore, employmentTypeScore, experienceScore, familyProfileScore, genderPreferenceScore, getAnswerValues, graduationYearScore, heightScore, languageScore, loveLanguageScore, multiSelectScore, occupationScore, orientationScore, petScore, photoScore, profileCompletenessScore, religionScore, salaryScore, smokeScore, workoutScore, zodiacScore } from "./matchScore";

export function calculateMatchScore(me: any, user: any) {

    let score = 0;

    score += graduationYearScore(
        me.eduWork?.graduationYear,
        user.eduWork?.graduationYear
    );

    // Gender Preference
    score += genderPreferenceScore(
        me.gender,
        me.profile?.interested_in,
        user.gender,
        user.profile?.interested_in
    );

    score += orientationScore(
        me.profile?.sexual_orientation,
        user.profile?.sexual_orientation
    );

    // Age
    score += ageScore(
        me.birth_date,
        user.birth_date
    );

    // Height
    score += heightScore(
        me.height,
        user.height
    );

    score += educationScore(
        me.eduWork?.highestEdu,
        user.eduWork?.highestEdu
    );

    score += degreeScore(
        me.eduWork?.degree,
        user.eduWork?.degree
    );

    score += employmentTypeScore(
        me.eduWork?.employmentTypeId,
        user.eduWork?.employmentTypeId
    );

    score += experienceScore(
        me.eduWork?.experienceId,
        user.eduWork?.experienceId
    );

    score += ambitionScore(
        me.eduWork?.ambitionId,
        user.eduWork?.ambitionId
    );

    score += salaryScore(
        me.eduWork?.salaryRangeId,
        user.eduWork?.salaryRangeId
    );

    score += religionScore(
        me.profile?.religionId,
        user.profile?.religionId
    );

    score += communityScore(
        me.profile?.communityId,
        user.profile?.communityId
    );

    score += familyProfileScore(
        me.familyProfile,
        user.familyProfile
    );

    // score += distanceScore(distanceKm);

    const myAnswers = buildAnswerMap(me.answer ?? []);
    const otherAnswers = buildAnswerMap(user.answer ?? []);


    score += drinkScore(
        myAnswers["drinking"],
        otherAnswers["drinking"]
    );

    score += smokeScore(
        myAnswers["smoking"],
        otherAnswers["smoking"]
    );

    score += workoutScore(
        myAnswers["workout"],
        otherAnswers["workout"]
    );

    score += petScore(
        myAnswers["pets"],
        otherAnswers["pets"]
    );

    score += dietScore(
        myAnswers["diet"],
        otherAnswers["diet"]
    );

    score += communicationScore(
        myAnswers["communication_style"],
        otherAnswers["communication_style"]
    );

    score += loveLanguageScore(
        myAnswers["love_language"],
        otherAnswers["love_language"]
    );

    score += occupationScore(
        myAnswers["occupation"],
        otherAnswers["occupation"]
    );

    // Zodiac
    score += zodiacScore(
        myAnswers["star_sign"],
        otherAnswers["star_sign"]
    );

    score += exactAnswerScore(myAnswers.sleep, otherAnswers.sleep, 5);
    score += exactAnswerScore(myAnswers.travel, otherAnswers.travel, 5);

    for (const key of ["Favorites", "creativity"]) {
        score += multiSelectScore(
            getAnswerValues(me.answer, key),
            getAnswerValues(user.answer, key)
        );
    }
    score += exactAnswerScore(myAnswers.vip, otherAnswers.vip, 10);

    score += languageScore(
        me.profile?.languages?.map((l: any) => l.language?.name) ?? [],
        user.profile?.languages?.map((l: any) => l.language?.name) ?? []
    );

    // Bio
    score += bioScore(
        me.bio?.bio ?? undefined,
    user.bio?.bio ?? undefined
    );

    // Photos
    score += photoScore(
        me.photos?.length ?? 0,
        user.photos?.length ?? 0
    );

    // Optional profile completeness
    score += Math.min(
        profileCompletenessScore(me),
        profileCompletenessScore(user)
    );

    const MAX_SCORE = 186;

    return {
       score: Math.round(score * 100) / 100,
  percentage: Math.max(
    0,
    Math.min(
      100,
      Math.round((score / MAX_SCORE) * 100),
    ),
  ),
    };
}