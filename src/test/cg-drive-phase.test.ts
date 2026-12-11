import { describe, expect, it } from "vitest";
import {
  cgDesigneeShortName,
  driveCalendarPhase,
  driveCountdown,
  driveDateLabel,
  driveDateRangeLabel,
  driveDayLabel,
  driveOrdering,
  drivePhase,
  driveStrip,
  type CGDrive,
} from "../lib/cg-drive-phase";

// Opens 2027-01-07 00:00 and closes 2027-01-31 23:59, both Central (UTC-6 in January).
const drive: CGDrive = {
  name: "Quarterly Program Pantry Drive",
  opensAt: "2027-01-07T06:00:00Z",
  closesAt: "2027-02-01T05:59:00Z",
  pickupEstimate: "February 15",
  nextOpens: "2027-04-07",
  demoPhase: "auto",
};
const at = (iso: string) => Date.parse(iso);

describe("Pantry Drive phase from Central time", () => {
  it("is before until midnight Central on January 7", () => {
    expect(driveCalendarPhase(drive, at("2027-01-07T05:59:59Z"))).toBe("before");
    expect(driveCalendarPhase(drive, at("2027-01-07T06:00:00Z"))).toBe("open");
  });
  it("is open through 23:59 Central on January 31, then closed", () => {
    expect(driveCalendarPhase(drive, at("2027-02-01T05:59:00Z"))).toBe("open");
    expect(driveCalendarPhase(drive, at("2027-02-01T06:00:00Z"))).toBe("closed");
  });
  it("lets the admin demo phase override the calendar, and Auto follow it", () => {
    const december = at("2026-12-11T00:00:00Z");
    expect(drivePhase(drive, december)).toBe("before");
    expect(drivePhase({ ...drive, demoPhase: "open" }, december)).toBe("open");
    expect(drivePhase({ ...drive, demoPhase: "closed" }, december)).toBe("closed");
    expect(drivePhase({ ...drive, demoPhase: "before" }, at("2027-01-20T00:00:00Z"))).toBe("before");
  });
});

describe("Pantry Drive countdown strip", () => {
  it("counts whole days until the last 3 days", () => {
    expect(driveCountdown(drive.closesAt, at("2027-01-19T12:00:00Z"))).toEqual({ text: "12 days", urgent: false });
  });
  it("shows hours and turns urgent in the last 3 days", () => {
    expect(driveCountdown(drive.closesAt, at("2027-01-30T00:59:00Z"))).toEqual({ text: "2 days 5 hours", urgent: true });
    expect(driveCountdown(drive.closesAt, at("2027-02-01T00:59:00Z"))).toEqual({ text: "5 hours", urgent: true });
    expect(driveCountdown(drive.closesAt, at("2027-02-01T05:30:00Z"))).toEqual({ text: "less than an hour", urgent: true });
  });
  it("words the strip for each phase and hides it when closed", () => {
    expect(driveStrip(drive, 254, at("2027-01-19T12:00:00Z"))).toEqual({
      lead: "Pantry Drive ends in 12 days",
      middle: "Bulk prices on 254 everyday items",
      action: "Start your list",
      to: "drive",
      urgent: false,
    });
    expect(driveStrip(drive, 254, at("2026-12-11T00:00:00Z"))).toMatchObject({
      lead: "Pantry Drive opens January 7",
      action: "Create your account now",
      to: "register",
    });
    expect(driveStrip(drive, 254, at("2027-03-01T00:00:00Z"))).toBeNull();
  });
  it("names the opening days in Central time", () => {
    expect(driveDayLabel(drive.opensAt)).toBe("January 7");
    expect(driveDateLabel("2027-04-07")).toBe("April 7");
    expect(driveDateRangeLabel(drive.opensAt, drive.closesAt)).toBe("January 7-31");
    expect(driveDateRangeLabel("2027-01-25T06:00:00Z", "2027-02-11T05:59:00Z")).toBe("January 25-February 10");
  });
});

describe("everyday contribution badge name", () => {
  it("shortens the designee", () => {
    expect(cgDesigneeShortName("Center Grove Education Foundation")).toBe("CGEF");
    // A browser that still holds the old default fund name shows the new one.
    expect(cgDesigneeShortName("Center Grove Community Alliance Fund")).toBe("CGEF");
    expect(cgDesigneeShortName("Center Grove Baseball 10U")).toBe("Baseball 10U");
    expect(cgDesigneeShortName("Trojans Football")).toBe("Trojans Football");
  });
});

describe("Pantry Drive ordering lock by phase", () => {
  it("before: the list can be built and edited, ordering waits for January 7", () => {
    const o = driveOrdering(drive, at("2026-12-11T00:00:00Z"));
    expect(o).toEqual({ phase: "before", canEditList: true, canOrder: false, message: "Ordering opens January 7." });
  });
  it("open: the list can be edited and ordered, with no lock message", () => {
    const o = driveOrdering(drive, at("2027-01-20T18:00:00Z"));
    expect(o).toEqual({ phase: "open", canEditList: true, canOrder: true, message: null });
  });
  it("closed: the list is read-only and ordering is off, with the closing and next dates", () => {
    const o = driveOrdering(drive, at("2027-02-01T06:00:00Z"));
    expect(o).toEqual({
      phase: "closed",
      canEditList: false,
      canOrder: false,
      message: "The Pantry Drive closed on January 31. Next drive opens April 7.",
    });
  });
  it("locks and unlocks exactly at the opening and closing minutes", () => {
    expect(driveOrdering(drive, at("2027-01-07T05:59:59Z")).canOrder).toBe(false);
    expect(driveOrdering(drive, at("2027-01-07T06:00:00Z")).canOrder).toBe(true);
    expect(driveOrdering(drive, at("2027-02-01T05:59:00Z")).canOrder).toBe(true);
    expect(driveOrdering(drive, at("2027-02-01T06:00:00Z")).canOrder).toBe(false);
  });
  it("follows the admin demo phase instead of the calendar", () => {
    const december = at("2026-12-11T00:00:00Z");
    expect(driveOrdering({ ...drive, demoPhase: "open" }, december).canOrder).toBe(true);
    expect(driveOrdering({ ...drive, demoPhase: "closed" }, december).canEditList).toBe(false);
    const january = at("2027-01-20T18:00:00Z");
    expect(driveOrdering({ ...drive, demoPhase: "before" }, january)).toMatchObject({
      canEditList: true,
      canOrder: false,
      message: "Ordering opens January 7.",
    });
    expect(driveOrdering({ ...drive, demoPhase: "closed" }, january).canOrder).toBe(false);
  });
  it("leaves out the next date when none is set, and treats an unknown drive as closed", () => {
    expect(driveOrdering({ ...drive, nextOpens: null }, at("2027-03-01T00:00:00Z")).message).toBe(
      "The Pantry Drive closed on January 31.",
    );
    expect(driveOrdering(null, at("2027-01-20T18:00:00Z"))).toMatchObject({ canEditList: false, canOrder: false });
  });
});
