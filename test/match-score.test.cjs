const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateMatchScore } = require("../src/utils/matchScore.constants");

function answers(fields) {
  return Object.entries(fields).flatMap(([key, values]) =>
    [values].flat().map(value => ({ question: { key }, option: { value } })),
  );
}

const interests = { Favorites: "movies", creativity: "art", vip: "casual" };
const lifestyle = {
  drinking: "NOT_FOR_ME", smoking: "NON_SMOKER", workout: "NEVER",
  pets: "DOG", diet: "VEGAN", sleep: "early", travel: "often",
};

test("only current interests earn points, including partial overlap", () => {
  const me = { answer: answers({ ...interests, music: "rock", fan_favorites: "old" }) };
  assert.equal(calculateMatchScore(me, me).score, 30);
  const other = { answer: answers({ Favorites: ["movies", "sports"], vip: "other" }) };
  assert.equal(calculateMatchScore(me, other).score, 5);
});

test("each lifestyle field earns five points for a match and zero when missing", () => {
  for (const [key, value] of Object.entries(lifestyle)) {
    const user = { answer: answers({ [key]: value }) };
    assert.equal(calculateMatchScore(user, user).score, 5, key);
    assert.equal(calculateMatchScore(user, {}).score, 0, key);
  }
});

test("fully matching profiles reach exactly 186 points", () => {
  const user = {
    gender: "MALE", birth_date: new Date("1995-01-01"), height: 170,
    profile: {
      interested_in: "EVERYONE", sexual_orientation: "BISEXUAL",
      religionId: 1, communityId: 1, languages: [{ language: { name: "Hindi" } }],
    },
    eduWork: {
      graduationYear: 2018, highestEdu: "MASTER", degree: "MBA",
      employmentTypeId: 1, experienceId: 1, ambitionId: 1, salaryRangeId: 1,
    },
    familyProfile: {
      familyStatusId: 1, familyTypeId: 1, familyIncomeId: 1, familyHomeId: 1,
      nativePlaceId: 1, siblings: [{ siblingTypeId: 1, maritalId: 1 }],
    },
    answer: answers({
      ...interests, ...lifestyle, communication_style: "text", love_language: "time",
      occupation: "teacher", star_sign: "aries",
    }),
    photos: Array(5).fill({}), bio: { bio: "a".repeat(100) },
  };
  assert.deepEqual(calculateMatchScore(user, user), { score: 186, percentage: 100 });
});
