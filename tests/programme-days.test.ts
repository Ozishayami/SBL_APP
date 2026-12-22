import { expect, it } from "vitest";
import { buildProgramme, slugify } from "@/lib/programme-store";

it("keeps sessions reachable when their day is removed from the event", () => {
  const ev = { $id: "agm", data: JSON.stringify({ title: "AGM", days: [{ day: 1, label: "Day 1", date: "" }] }) };
  const ses = { $id: "talk", event_slug: "agm", data: JSON.stringify({ title: "Talk", day: 3, start: "09:00", end: "10:00" }) };
  expect(buildProgramme([ev], [ses], [], []).sessions[0]!.day).toBe(1);
});
it("makes ids the database accepts", () => {
  expect(slugify("- Opening — remarks")).toBe("opening-remarks");
  expect(slugify("_private")).not.toMatch(/^[-_]/);
});
