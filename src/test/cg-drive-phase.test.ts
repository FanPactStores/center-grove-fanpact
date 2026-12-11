import { describe, expect, it } from "vitest";
import {
  cgDesigneeShortName,
  driveCalendarPhase,
  driveCountdown,
  driveDateLabel,
  driveDayLabel,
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
  });
});

describe("everyday contribution badge name", () => {
  it("shortens the designee", () => {
    expect(cgDesigneeShortName("Center Grove Community Alliance Fund")).toBe("Alliance Fund");
    expect(cgDesigneeShortName("Center Grove Baseball 10U")).toBe("Baseball 10U");
    expect(cgDesigneeShortName("Trojans Football")).toBe("Trojans Football");
  });
});
