import { describe, expect, it } from "vitest";
import { cleanProfile, createMember, getMember, invalidContact, updateMember } from "@/lib/auth/members";

describe("member profile", () => {
  it("keeps valid fields and drops bad ones", () => {
    const p = cleanProfile({
      title: " Partner ", organization: "Adeyemi & Co.", practiceAreas: ["Tax", "Tax", "Made up", "Capital Markets"],
      yearOfCall: 2012, city: "Lagos", email: "Ada@Firm.com", phone: "+234 803 000 0000",
      linkedin: "linkedin.com/in/ada-obi", completedMs: 5, role: "organiser",
    });
    expect(p).toEqual({
      title: "Partner", organization: "Adeyemi & Co.", practiceAreas: ["Tax", "Capital Markets"], yearOfCall: 2012, city: "Lagos",
      email: "ada@firm.com", phone: "+234 803 000 0000", linkedin: "https://linkedin.com/in/ada-obi", completedMs: 5,
    });
    expect(cleanProfile({ yearOfCall: 1800, email: "nope", phone: "call me", linkedin: "https://evil.example/x" })).toEqual({});
  });
  it("explains rejected contact details", () => {
    expect(invalidContact({ email: "a@b" })).toMatch(/email/);
    expect(invalidContact({ phone: "abc" })).toMatch(/Phone/);
    expect(invalidContact({ linkedin: "facebook.com/me" })).toMatch(/LinkedIn/);
    expect(invalidContact({ email: "a@b.co", phone: "08030000000", linkedin: "www.linkedin.com/in/x" })).toBeNull();
  });
  it("merges profile updates and clears with undefined", async () => {
    const r = await createMember({ username: "merge.test", name: "Merge Test", role: "member", password: "password-123" });
    expect(r.ok).toBe(true);
    const id = r.ok ? r.member.id : "";
    await updateMember(id, { profile: { title: "Associate", organization: "Firm", bio: "Hello" } });
    await updateMember(id, { profile: { email: "m@firm.com", bio: undefined } });
    expect((await getMember(id))!.profile).toEqual({ title: "Associate", organization: "Firm", email: "m@firm.com" });
  });
});
