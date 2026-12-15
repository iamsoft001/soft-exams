
/**
 * SOFT EXAMS
 * JAMB Admission Requirements Comparison Engine
 *
 * Version 1
 *
 * Supported:
 * 1. Fixed subjects + either A or B
 * 2. Fixed subjects + any N of a named list
 * 3. Fixed subjects + any other subject in a verified group
 * 4. Fixed subjects + any other N subjects
 *
 * Unsupported or ambiguous requirements return MANUAL_REVIEW.
 */


const DEFAULT_ALIASES = {
  // English Language
  English: "English Language",
  "Use of English": "English Language",

  // Mathematics
  Maths: "Mathematics",
  Math: "Mathematics",

  // Religious Studies
  CRS: "Christian Religious Studies",
  CRK: "Christian Religious Studies",
  "Christian Religious Knowledge": "Christian Religious Studies",
  "Christian Religion": "Christian Religious Studies",

  IS: "Islamic Studies",
  IRS: "Islamic Studies",
  "Islamic Religious Studies": "Islamic Studies",
  "Islamic Religious Knowledge": "Islamic Studies",

  // Agricultural Science
  Agric: "Agricultural Science",
  "Agric Science": "Agricultural Science",
  "Agricultural Studies": "Agricultural Science",

  // Literature
  Literature: "Literature in English",
  Lit: "Literature in English",
  "Lit in English": "Literature in English",

  // Further Mathematics
  "F/Maths": "Further Mathematics",
  "Further Maths": "Further Mathematics",
  "Further Math": "Further Mathematics",

  // Government and History
  Govt: "Government",
  Gov: "Government",

  // Computer Studies
  Computer: "Computer Studies",
  "Computer Science": "Computer Studies",
};


const GROUP_ALIASES = {
  science: "science",
  "social science": "social_sciences",
  "social sciences": "social_sciences",
  arts: "arts",
  commercial: "commercial",
  languages: "languages",
};

function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[().,:;]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanRequirement(value) {
  return String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\t/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!]+$/, "");
}

function createSubjectResolver(availableSubjects, aliases = {}) {
  const aliasMap = {
    ...DEFAULT_ALIASES,
    ...aliases,
  };

  const canonicalSubjects = availableSubjects.map((subject) =>
    typeof subject === "string" ? subject : subject.name
  );

  const subjectLookup = new Map();

  canonicalSubjects.forEach((subject) => {
    subjectLookup.set(normalize(subject), subject);
  });

  Object.entries(aliasMap).forEach(([alias, canonical]) => {
    const actualSubject = subjectLookup.get(normalize(canonical));

    if (actualSubject) {
      subjectLookup.set(normalize(alias), actualSubject);
    }
  });

  return (value) => subjectLookup.get(normalize(value)) || null;
}


function splitSubjectList(value) {
  // Slash-separated requirements need special interpretation.
  // Do not assume that both subjects are compulsory.
  if (value.includes("/")) {
    return null;
  }

  return value
    .replace(/^(?:the following|the following subjects)\s*/i, "")
    .replace(/^subjects?\s*:\s*/i, "")
    .replace(/^science subjects?\s*:\s*/i, "")
    .replace(/^arts subjects?\s*:\s*/i, "")
    .replace(/^social science subjects?\s*:\s*/i, "")
    .split(/\s*(?:,|\band\b|\bor\b)\s*/i)
    .map((item) => item.trim())
    .filter(Boolean);
}



function resolveSubjectList(value, resolveSubject) {
  const parts = splitSubjectList(value);

  if (!parts || parts.length === 0) {
    return null;
  }

  const resolved = parts.map(resolveSubject);

  if (resolved.some((item) => !item)) {
    return null;
  }

  return [...new Set(resolved)];
}

// Parses compulsory subjects and simple A/B alternatives.
// A/B means A OR B, never both.
function resolveRequirementGroups(value, resolveSubject) {
  const parts = String(value ?? "")
    .replace(/^(?:the following|the following subjects)\s*/i, "")
    .split(/\s*(?:,|\band\b)\s*/i)
    .map((item) => item.trim())
    .filter(Boolean);

  if (parts.length === 0) return null;

  const groups = parts.map((part) => {
    if (part.includes("/")) {
      const alternatives = part.split("/").map((item) => item.trim());

      if (alternatives.length !== 2) return null;

      const resolved = alternatives.map(resolveSubject);

      if (resolved.some((item) => !item)) return null;
      if (resolved[0] === resolved[1]) return null;

      return resolved;
    }

    const subject = resolveSubject(part);
    return subject ? [subject] : null;
  });

  if (groups.some((group) => !group)) return null;

  return groups;
}

function evaluateRequiredSubjectGroups(groups, selected) {
  const missingGroups = groups.filter(
    (group) => !group.some((subject) => selected.has(subject))
  );

  if (missingGroups.length > 0) {
    return result(
      "MISSING_SUBJECTS",
      "At least one subject from each required group is missing.",
      {
        missingSubjectGroups: missingGroups,
        missingSubjects: missingGroups.flat(),
      }
    );
  }

  return null;
}
function result(status, message, details = {}) {
  return {
    status,
    message,
    ...details,
  };
}

function evaluateRequiredSubjects(required, selected) {
  const missing = required.filter((subject) => !selected.has(subject));

  if (missing.length > 0) {
    return result(
      "MISSING_SUBJECTS",
      "Some compulsory subjects are missing.",
      { missingSubjects: missing }
    );
  }

  return null;
}

/**
 * Main comparison function.
 *
 * @param {string} requirementText Official JAMB UTME requirement.
 * @param {string[]} selectedSubjects Student's selected subject names.
 * @param {object} options
 * @param {string[]} options.availableSubjects Active JAMB subject names.
 * @param {object} options.aliases Additional verified aliases.
 * @param {object} options.subjectGroups Verified subject group memberships.
 *
 * subjectGroups example:
 * {
 *   science: ["Biology", "Chemistry", "Physics"],
 *   social_sciences: ["Economics", "Government", "Geography"]
 * }
 */
export function compareJambRequirement(
  requirementText,
  selectedSubjects = [],
  options = {}
) {
  const {
    availableSubjects = [],
    aliases = {},
    subjectGroups = {},
  } = options;

  if (!requirementText || !String(requirementText).trim()) {
    return result(
      "REQUIREMENT_UNAVAILABLE",
      "JAMB has not supplied a UTME subject requirement."
    );
  }

  if (!Array.isArray(selectedSubjects) || selectedSubjects.length === 0) {
    return result(
      "MANUAL_REVIEW",
      "Student subject selections are unavailable."
    );
  }

  if (!Array.isArray(availableSubjects) || availableSubjects.length === 0) {
    return result(
      "MANUAL_REVIEW",
      "The active JAMB subject catalogue is unavailable."
    );
  }

  const resolveSubject = createSubjectResolver(
    availableSubjects,
    aliases
  );

  const selected = new Set(
    selectedSubjects
      .map(resolveSubject)
      .filter(Boolean)
  );

  if (selected.size !== selectedSubjects.length) {
    return result(
      "MANUAL_REVIEW",
      "One or more selected subjects could not be recognised."
    );
  }

  const text = cleanRequirement(requirementText);

  // Pattern 1:
  // Biology, Chemistry and either Physics or Mathematics.
  // Biology, Chemistry and Physics or Mathematics.
  const eitherPattern =
    /^(.+?)\s+and\s+(?:either\s+)?(.+?)\s+or\s+(.+)$/i;

  const eitherMatch = text.match(eitherPattern);

 if (eitherMatch) {
  const fixed = resolveSubjectList(
    eitherMatch[1],
    resolveSubject
  );

    const optionA = resolveSubject(eitherMatch[2]);
    const optionB = resolveSubject(eitherMatch[3]);

    if (!fixed || !optionA || !optionB) {
      return result(
        "MANUAL_REVIEW",
        "The alternative subject wording could not be safely interpreted."
      );
    }

    const missingResult = evaluateRequiredSubjects(fixed, selected);

    if (missingResult) return missingResult;

    const chosenAlternative = [optionA, optionB].filter(
      (subject) => selected.has(subject)
    );

    if (chosenAlternative.length === 0) {
      return result(
        "MISSING_SUBJECTS",
        "Choose either of the required alternative subjects.",
        { missingSubjects: [optionA, optionB] }
      );
    }

    return result(
      "MATCH",
      "The selected subjects satisfy the fixed subjects and alternative requirement.",
      {
        compulsorySubjects: fixed,
        alternativeSubjects: [optionA, optionB],
        selectedAlternative: chosenAlternative,
      }
    );
  }

  // Pattern 2:
  // Mathematics and any two of Physics, Chemistry and Biology.
  // Mathematics and any two of the following Science subjects: ...
  const anyOfPattern =
    /^(.+?)\s+and\s+any\s+(one|two|three|four|\d+)(?:\s*\(\s*\d+\s*\))?\s+of\s+(.+)$/i;

  const anyOfMatch = text.match(anyOfPattern);

  if (anyOfMatch) {
    const fixed = resolveSubjectList(
      anyOfMatch[1],
      resolveSubject
    );

    const requiredCount = Number(
      {
        one: 1,
        two: 2,
        three: 3,
        four: 4,
      }[anyOfMatch[2].toLowerCase()] || anyOfMatch[2]
    );

    const optionsList = resolveSubjectList(
      anyOfMatch[3].replace(/^the following\s*/i, ""),
      resolveSubject
    );

    if (
      !fixed ||
      !optionsList ||
      !Number.isInteger(requiredCount) ||
      requiredCount < 1 ||
      requiredCount > optionsList.length
    ) {
      return result(
        "MANUAL_REVIEW",
        "The subject alternatives could not be interpreted confidently."
      );
    }

    const missingResult = evaluateRequiredSubjects(fixed, selected);

    if (missingResult) return missingResult;

    const chosen = optionsList.filter((subject) =>
      selected.has(subject)
    );

    if (chosen.length < requiredCount) {
      return result(
        "MISSING_SUBJECTS",
        `Select at least ${requiredCount} subjects from the listed alternatives.`,
        {
          requiredCount,
          availableAlternatives: optionsList,
          selectedAlternatives: chosen,
          additionalSubjectsNeeded: requiredCount - chosen.length,
        }
      );
    }

    return result(
      "MATCH",
      "The selected subjects satisfy the fixed and alternative requirements.",
      {
        compulsorySubjects: fixed,
        requiredCount,
        availableAlternatives: optionsList,
        selectedAlternatives: chosen,
      }
    );
  }

  // Pattern 3:
  // Mathematics and any other Science subject.
  
  // Pattern 3:
  // Mathematics and any other Science subject.
  // Also supports simple alternatives in the fixed subjects,
  // such as Biology/Agricultural Science.
  const categoryPattern =
    /^(.+?)\s+and\s+any\s+other\s+(science|social sciences?|arts|commercial|languages)\s+subjects?$/i;

  const categoryMatch = text.match(categoryPattern);

  if (categoryMatch) {
    const fixedGroups = resolveRequirementGroups(
      categoryMatch[1],
      resolveSubject
    );

    const fixedSubjects = fixedGroups
      ? fixedGroups.flat()
      : null;

    const groupKey =
      GROUP_ALIASES[normalize(categoryMatch[2])];

    const groupSubjects = groupKey
      ? subjectGroups[groupKey]
      : null;

    if (!fixedGroups || !Array.isArray(groupSubjects)) {
      return result(
        "MANUAL_REVIEW",
        "The subject group or fixed alternatives could not be safely interpreted."
      );
    }

    const resolvedGroup = groupSubjects
      .map(resolveSubject)
      .filter(Boolean)
      .filter((subject) => !fixedSubjects.includes(subject));

    if (resolvedGroup.length === 0) {
      return result(
        "MANUAL_REVIEW",
        "No verified alternative subjects are available in this group."
      );
    }

    const missingResult = evaluateRequiredSubjectGroups(
      fixedGroups,
      selected
    );

    if (missingResult) return missingResult;

    const chosen = resolvedGroup.filter((subject) =>
      selected.has(subject)
    );

    if (chosen.length < 1) {
      return result(
        "MISSING_SUBJECTS",
        `Select at least one other ${categoryMatch[2]} subject.`,
        {
          compulsorySubjects: fixedGroups
            .filter((group) => group.length === 1)
            .flat(),
          alternativeSubjectGroups: fixedGroups.filter(
            (group) => group.length === 2
          ),
          availableAlternatives: resolvedGroup,
        }
      );
    }

    return result(
      "MATCH",
      "The selected subjects satisfy the fixed subjects and subject-group requirement.",
      {
        compulsorySubjects: fixedGroups
          .filter((group) => group.length === 1)
          .flat(),
        alternativeSubjectGroups: fixedGroups.filter(
          (group) => group.length === 2
        ),
        selectedAlternative: chosen,
        subjectGroup: groupKey,
      }
    );
  }

  // Pattern 4:
  // English Language and any other three subjects.
  const anyOtherPattern =
    /^(.+?)\s+and\s+any\s+other\s+(one|two|three|four|\d+)(?:\s*\(\s*\d+\s*\))?\s+subjects?$/i;

  const anyOtherMatch = text.match(anyOtherPattern);

  if (anyOtherMatch) {
    const fixed = resolveSubjectList(
      anyOtherMatch[1],
      resolveSubject
    );

    const requiredCount = Number(
      {
        one: 1,
        two: 2,
        three: 3,
        four: 4,
      }[anyOtherMatch[2].toLowerCase()] || anyOtherMatch[2]
    );

    if (!fixed || !Number.isInteger(requiredCount)) {
      return result(
        "MANUAL_REVIEW",
        "The general subject requirement could not be interpreted."
      );
    }

    const missingResult = evaluateRequiredSubjects(fixed, selected);

    if (missingResult) return missingResult;

    const chosen = [...selected].filter(
      (subject) => !fixed.includes(subject)
    );

    if (chosen.length < requiredCount) {
      return result(
        "MISSING_SUBJECTS",
        `Select ${requiredCount} additional subjects.`,
        {
          compulsorySubjects: fixed,
          additionalSubjectsNeeded: requiredCount - chosen.length,
        }
      );
    }

    return result(
      "MATCH",
      "The selected subjects satisfy the stated general requirement.",
      {
        compulsorySubjects: fixed,
        additionalSubjects: chosen,
        requiredCount,
      }
    );
  }
  // Pattern 5:
  // A straightforward list of compulsory subjects.
  // Example: Chemistry, Biology and Physics.
  // Do not use this rule when the wording contains alternatives.
 const containsUnsupportedAlternativeLanguage =
  /\b(any|either|or|other|one of|two of|three of|four of|at least|from)\b/i.test(text);

const requiredGroups = resolveRequirementGroups(
  text,
  resolveSubject
);

if (!containsUnsupportedAlternativeLanguage && requiredGroups) {
  const missingResult = evaluateRequiredSubjectGroups(
    requiredGroups,
    selected
  );

  if (missingResult) return missingResult;

  return result(
    "MATCH",
    "All compulsory subjects and simple alternatives are satisfied.",
    {
      compulsorySubjects: requiredGroups
        .filter((group) => group.length === 1)
        .flat(),
      alternativeSubjectGroups: requiredGroups.filter(
        (group) => group.length === 2
      ),
    }
  );
}
  return result(
    "MANUAL_REVIEW",
    "This JAMB requirement uses wording that is not yet supported by the comparison engine.",
    {
      originalRequirement: requirementText,
    }
  );
}
