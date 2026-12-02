# 24: Ten lessons, done by playing

**What to build:** The lesson runner, its predicates and the ten lessons of `lessons.md`, in English and Spanish.

A lesson is `ui/public/lessons/<id>.json` and, where it starts from something, `<id>.lf`. It opens as a new project named after the lesson; the step strip sits above the foot with the text, the count, *back* and *leave*; the part a step points at is ringed and brought into view; a step is done when its predicate turns true, checked on every answer from the engine. Leaving keeps the project. Done marks are kept on the device. *learn* on the first screen and the set face lists the lessons with their minutes and marks.

Write the Spanish with the English. The service worker keeps the lessons for offline.

**Blocked by:** 22, 23, 11, 15, 29

**Status:** ready-for-agent

**Spec:** `../spec.md`

- [ ] Every predicate is tested against small made-up projects
- [ ] Every shipped lesson loads: each `at` names a part that exists and each `done` uses only the listed predicates (unit test)
- [ ] Lesson 1 is driven from its first step to its last by Playwright at 360 wide
- [ ] The strip never covers the part it points at, at 360 × 740
- [ ] *leave* at any step keeps the project in the library
- [ ] A person who has not used Mjolnir does lessons 1, 3 and 4 while the owner watches, and what stopped them is written here
