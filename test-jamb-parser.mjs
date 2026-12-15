
import { compareJambRequirement } from "./src/lib/jambRequirementParser.js";

const subjects = [
  "Agricultural Science",
  "Biology",
  "Chemistry",
  "Christian Religious Studies",
  "Commerce",
  "Computer Studies",
  "Economics",
  "English Language",
  "Geography",
  "Government",
  "History",
  "Islamic Studies",
  "Literature in English",
  "Mathematics",
  "Physics",
  "Principles of Accounts",
];

const options = {
  availableSubjects: subjects,

  // Temporary test data only.
  // These are NOT yet approved database memberships.
  subjectGroups: {
    science: [
      "Biology",
      "Chemistry",
      "Physics",
      "Agricultural Science",
    ],

    arts: [
      "Christian Religious Studies",
      "Government",
      "History",
      "Literature in English",
    ],

    social_sciences: [
      "Economics",
      "Government",
      "Geography",
      "History",
      "Commerce",
    ],
  },
};

const tests = [
  {
    name: "Nursing - fixed subjects",
    requirement: "Chemistry, Biology and Physics",
    selected: [
      "English Language",
      "Biology",
      "Chemistry",
      "Physics",
    ],
    expected: "MATCH",
  },
  {
    name: "Either Physics or Mathematics",
    requirement: "Biology, Chemistry and either Physics or Mathematics.",
    selected: [
      "English Language",
      "Biology",
      "Chemistry",
      "Mathematics",
    ],
    expected: "MATCH",
  },
  {
    name: "Any two of three subjects",
    requirement: "Mathematics and any two of Physics, Chemistry and Biology.",
    selected: [
      "English Language",
      "Mathematics",
      "Biology",
      "Chemistry",
    ],
    expected: "MATCH",
  },
  {
    name: "UNILAG Accounting - unverified alias",
    requirement:
      "English Language, Mathematics, Economics and any one of Financial Accounting, Geography, Government and Biology.",
    selected: [
      "English Language",
      "Mathematics",
      "Economics",
      "Geography",
    ],
    expected: "MANUAL_REVIEW",
  },
  {
    name: "Any three subjects - unclear requirement",
    requirement: "Any three (3) subjects.",
    selected: [
      "English Language",
      "Mathematics",
      "Biology",
      "Chemistry",
    ],
    expected: "MANUAL_REVIEW",
  },
    {
    name: "Any other Social Science subject",
    requirement:
      "Mathematics, Economics and any other Social Science subject.",
    selected: [
      "English Language",
      "Mathematics",
      "Economics",
      "Government",
    ],
    expected: "MATCH",
  },
  {
    name: "Any other Science subject",
    requirement:
      "Biology, Chemistry and any other Science subject.",
    selected: [
      "English Language",
      "Biology",
      "Chemistry",
      "Physics",
    ],
    expected: "MATCH",
  },
  {
    name: "Any other Arts subject",
    requirement:
      "Literature in English and any other Arts subject.",
    selected: [
      "English Language",
      "Literature in English",
      "Christian Religious Studies",
      "Government",
    ],
    expected: "MATCH",
  },
  {
    name: "Missing required Science group subject",
    requirement:
      "Biology, Chemistry and any other Science subject.",
    selected: [
      "English Language",
      "Biology",
      "Chemistry",
      "Mathematics",
    ],
    expected: "MISSING_SUBJECTS",
  },

  {
    name: "Slash-separated science alternatives",
    requirement:
      "Biology/Agricultural Science, Chemistry and any other Science subject.",
    selected: [
      "English Language",
      "Biology",
      "Chemistry",
      "Physics",
    ],
    expected: "MATCH",
  },
  {
    name: "Slash-separated Arts alternatives",
    requirement:
      "Government/History and two of Social Science subjects.",
    selected: [
      "English Language",
      "Government",
      "Economics",
      "Geography",
    ],
    expected: "MANUAL_REVIEW",
  },
{
  name: "Government or History",
  requirement: "Government/History",
  selected: ["English Language", "History", "Mathematics", "Biology"],
  expected: "MATCH",
},
{
  name: "CRS or IS",
  requirement: "CRS/IS",
  selected: ["English Language", "Islamic Studies", "Mathematics", "Biology"],
  expected: "MATCH",
},
{
  name: "Biology or Agricultural Science",
  requirement: "Biology/Agricultural Science, Chemistry and any other Science subject.",
  selected: ["English Language", "Agricultural Science", "Chemistry", "Physics"],
  expected: "MATCH",
},
{
  name: "English alias",
  requirement: "English Language, Biology and Chemistry",
  selected: ["English", "Biology", "Chemistry", "Physics"],
  expected: "MATCH",
},
{
  name: "Maths alias",
  requirement: "English Language, Mathematics and Biology",
  selected: ["English Language", "Maths", "Biology", "Chemistry"],
  expected: "MATCH",
},
{
  name: "Agric alias",
  requirement: "English Language, Agricultural Science and Chemistry",
  selected: ["English Language", "Agric", "Chemistry", "Physics"],
  expected: "MATCH",
},
{
  name: "CRS alias",
  requirement: "English Language, Christian Religious Studies and Government",
  selected: ["English Language", "CRS", "Government", "History"],
  expected: "MATCH",
},
{
  name: "Government alias",
  requirement: "English Language, Government and History",
  selected: ["English Language", "Govt", "History", "Biology"],
  expected: "MATCH",
},
{
  name: "Literature alias",
  requirement: "English Language, Literature in English and Government",
  selected: ["English Language", "Lit", "Government", "History"],
  expected: "MATCH",
},
];

let passed = 0;

console.log("SOFT EXAMS - JAMB PARSER TESTS");
console.log("--------------------------------");

for (const test of tests) {
  const result = compareJambRequirement(
    test.requirement,
    test.selected,
    options
  );

  const success = result.status === test.expected;

  if (success) passed++;

  console.log(
    `${success ? "PASS" : "FAIL"}: ${test.name}`
  );

  console.log("Expected:", test.expected);
  console.log("Received:", result.status);
  console.log("Explanation:", result.message);
  console.log("--------------------------------");
}

console.log(`RESULT: ${passed}/${tests.length} tests passed.`);
