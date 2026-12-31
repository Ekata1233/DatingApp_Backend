const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateMatchScore } = require("../src/utils/matchScore.constants");

function answers(fields) {
  return Object.entries(fields).flatMap(([key, values]) =>
    [values].flat().map(value => ({ question: { key }, option: { value } })),
  );
}

const keys = [
  "Entertainment_&_Music", "travel_&_outings", "Food_&_Dining",
  "Fitness_&_Sports", "Lifestyle_&_Social", "creativity",
  "Personal_Interests_&_Growth", "vip", "Business",
];

function score(fields) {
  const user = { answer: answers(fields) };
  return calculateMatchScore(user, user).score;
}

test("three comparable categories unlock the full budget, missing categories are skipped", () => {
  assert.equal(score({ creativity: "art" }), 21.67);
  assert.equal(score({ creativity: "art", Business: "sales" }), 43.33);
  const fields = { creativity: "art", Business: "sales", "Food_&_Dining": "tea" };
  const user = { answer: answers(fields) };
  assert.equal(calculateMatchScore(user, { answer: answers({ ...fields, "Fitness_&_Sports": "run" }) }).score, 65);
  assert.equal(score({ Favorites: "old", music: "old" }), 0);
});

test("all nine categories use Jaccard similarity and VIP requires mutual eligibility", () => {
  const a = { answer: answers(Object.fromEntries(keys.map(k => [k, ["a", "b", "A"]]))) };
  const b = { answer: answers(Object.fromEntries(keys.map(k => [k, [" B ", "c"]]))) };
  assert.equal(calculateMatchScore(a, b, true).score, 21.67);
  const other = { answer: answers(Object.fromEntries(keys.map(k => [k, k === "vip" ? "c" : ["a","b"]]))) };
  assert.equal(calculateMatchScore(a, other).score, 65);
  assert.equal(calculateMatchScore(a, other, true).score, 57.78);
  assert.equal(score({ vip: "same" }), 0);
});

test("sleep and travel are separate four-point matches", () => {
  assert.equal(score({ sleep: "early", travel: "often" }), 8);
  assert.equal(calculateMatchScore({ answer: answers({sleep:"early"}) }, { answer: answers({sleep:"late"}) }).score, 0);
});

test("matching intentions receive all 11 points, regardless of photos or bio", () => {
  const user = { intentionId: "same" };
  const complete = { ...user, photos: Array(5).fill({}), bio: { bio: "a".repeat(100) } };
  assert.equal(calculateMatchScore(user, user).score, 11);
  assert.equal(calculateMatchScore(complete, complete).score, 11);
  assert.equal(calculateMatchScore(complete, { ...complete, intentionId: "different" }).score, 0);
  assert.equal(calculateMatchScore(user, {}).score, 0);
  assert.equal(calculateMatchScore({ intentionId: null }, { intentionId: null }).score, 0);
});

const interests = { creativity: "art", Business: "sales", "Food_&_Dining": "tea" };
const lifestyle = {
  drinking: "NOT_FOR_ME", smoking: "NON_SMOKER", workout: "NEVER",
  pets: "DOG", diet: "VEGAN", sleep: "early", travel: "often",
};

test("each lifestyle field earns four points for a match and zero when missing", () => {
  for (const [key, value] of Object.entries(lifestyle)) {
    const user = { answer: answers({ [key]: value }) };
    assert.equal(calculateMatchScore(user, user).score, 4, key);
    assert.equal(calculateMatchScore(user, {}).score, 0, key);
  }
});

test("fully matching profiles reach exactly 186 points", () => {
  const user = {
    intentionId: "same", gender: "MALE", birth_date: new Date("1995-01-01"), height: 170,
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
  for (const [field, points] of [["familyProfile", 5], ["eduWork", 26 * 15 / 29]]) {
    const partial = { [field]: user[field] };
    assert.equal(calculateMatchScore(partial, partial).score, Math.round(points * 100) / 100);
  }
  assert.deepEqual(calculateMatchScore(user, user), { score: 186, percentage: 100 });
});
