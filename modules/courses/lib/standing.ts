// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// Every usable course, with whether this person may open it and — only where
// they may — how far they are. Shared by the course list and the course card
// on `/dashboard`, so "carry on" means the same lesson in both places.
//
// Moved here from the course list (2026-12-19), with the three rules it kept:
//
// ⚠️ `usableCourses()`, not `allCourses()`: a course whose row does not hold
// is invisible to a member and named to the operator on the admin surface.
// Showing it would offer somebody a course that cannot open.
//
// ONE completions read for all courses, not one per course: completions are
// keyed on the bare unit slug (`../schema.ts`), so the member's set answers for
// every course at once.
//
// 🚨 **The outline is read for a course this member HOLDS, and for no other.**
// Nothing about the inside of an unbought course may reach a member — a lesson
// count is exactly that, and the cheapest way to keep the rule is not to have
// the number. So `standing` is null there and its query never runs.
//
// `next` is the same answer the course overview's card gives, from the same
// function: "carry on where you were" has to land on the same lesson on every
// page or one of them is lying.
import { courseAccessFor } from "./access";
import { usableCourses } from "./courses";
import { completedSlugsFor, courseOutline } from "./manage";
import { nextUnit, unitRefs, type UnitRef } from "../rules";

export interface CourseStanding {
  readonly done: number;
  readonly total: number;
  readonly next: UnitRef | null;
}

export async function coursesWithStanding(memberId: string, role: string | null, now = new Date()) {
  const courses = await usableCourses();
  const completed = await completedSlugsFor(memberId);
  return Promise.all(
    courses.map(async (course) => {
      const access = await courseAccessFor(memberId, role, course);
      if (!access.entitled) return { course, ...access, standing: null as CourseStanding | null };

      const blocks = await courseOutline(course.id);
      const units = unitRefs(blocks, access.startedAt, course.shape!, now);
      const standing: CourseStanding = {
        done: units.filter((unit) => completed.has(unit.slug)).length,
        total: units.length,
        next: nextUnit(units, completed),
      };
      return { course, ...access, standing };
    }),
  );
}

/** Where "carry on" leads: the next open lesson, else the course's overview. */
export function continueHref(courseSlug: string, standing: CourseStanding | null): string {
  const base = `/dashboard/course/${encodeURIComponent(courseSlug)}`;
  return standing?.next ? `${base}/${encodeURIComponent(standing.next.slug)}` : base;
}
