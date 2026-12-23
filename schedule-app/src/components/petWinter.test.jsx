import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PetWardrobe from "./PetWardrobe.jsx";
import PetHat from "./PetHat.jsx";
import PetNeckwear from "./PetNeckwear.jsx";
import { getPetByKey } from "./greetingPets.jsx";
import {
  WINTER_SEASON, HATS, NECKWEAR, COATS, emptyPet, adopt, award, keyFor, normalize, mergePets,
  winterMoments, isWinterSeason, isObtainable, hatsFor, neckwearFor, coatsFor, setCosmetic,
  visibleHat, visibleNeckwear, seasonalNeck, hatRequirement, neckwearRequirement, friendCosmetics,
  publicSummary, nextUnlockFor,
} from "../lib/pet.js";
import { unlockRoadmap } from "../lib/petInsights.js";

const WINTER = ["muffler", "bobble", "frostcrown"];
const day = iso => new Date(`${iso}T12:00:00`);
const adopted = () => adopt(emptyPet(), "cat", "Mochi", day("2026-09-04"));
/** `n` class marks recorded on one day. */
const marked = (n, iso = "2026-12-28", state = adopted(), tag = "c") => {
  let s = state;
  for (let i = 0; i < n; i++) s = award(s, keyFor.attendance(`${tag}${i}`), 32, day(iso));
  return s;
};
const earned = s => [...neckwearFor(s), ...hatsFor(s)].filter(k => WINTER.includes(k));

describe("winter moments", () => {
  it("counts class marks and focus sessions recorded inside the season, ends included", () => {
    let s = adopted();
    for (const iso of ["2026-12-22", WINTER_SEASON.start, WINTER_SEASON.end, "2027-02-01"]) {
      s = award(s, keyFor.attendance(iso), 32, day(iso));
      s = award(s, keyFor.focus(iso, 1), 20, day(iso));
    }
    expect(winterMoments(s)).toBe(4);
  });

  it("uses the day it was recorded, not the day in the key", () => {
    const s = award(adopted(), keyFor.attendance("2026-12-30_09:00_SM_A"), 32, day("2027-02-03"));
    expect(winterMoments(s)).toBe(0);
  });

  it("ignores care, streak and deadline awards", () => {
    let s = adopted();
    s = award(s, keyFor.care("2026-12-28", 1), 3, day("2026-12-28"));
    s = award(s, keyFor.streak("2026-12-28"), 10, day("2026-12-28"));
    s = award(s, keyFor.deadline("t1"), 60, day("2026-12-28"));
    expect(winterMoments(s)).toBe(0);
  });

  it("counts a key once, however often it is replayed or synced", () => {
    const phone = marked(6);
    expect(winterMoments(marked(6, "2026-12-29", phone))).toBe(6);
    const laptop = marked(3, "2026-12-30", marked(6), "d"); // the same 6 plus 3 of its own
    const merged = mergePets(phone, laptop);
    expect(winterMoments(merged)).toBe(9);
    expect(earned(merged)).toEqual(["muffler"]);
  });
});

describe("earning winter pieces", () => {
  it.each([[7, []], [8, ["muffler"]], [17, ["muffler"]], [18, ["muffler", "bobble"]],
    [29, ["muffler", "bobble"]], [30, ["muffler", "bobble", "frostcrown"]]])("at %i moments", (n, keys) => {
    expect(earned(marked(n))).toEqual(keys);
  });

  it("is not reached by XP, devotion or the legacy floor", () => {
    const rich = normalize({ ...adopted(), grantedXp: 100000, legacyXp: 100000 });
    expect(earned(rich)).toEqual([]);
    expect(setCosmetic(rich, "hat", "frostcrown").cosmetics.hat).toBe(null);
    expect(coatsFor(rich)).not.toContain(undefined);
  });

  it("stays wearable after the season, under the seasonal muffler too", () => {
    let s = marked(30);
    s = setCosmetic(setCosmetic(s, "hat", "frostcrown"), "neck", "muffler");
    s = normalize(JSON.parse(JSON.stringify(marked(2, "2027-03-10", s, "later"))));
    expect(s.cosmetics).toMatchObject({ hat: "frostcrown", neck: "muffler" });
    expect(visibleHat(s)).toBe("frostcrown");
    expect(visibleNeckwear(s)).toBe("muffler");
    expect(seasonalNeck(s, { winter: true })).toBe("muffler");
    expect(seasonalNeck(s, { winter: false })).toBe("muffler");
    expect(publicSummary(s)).toMatchObject({ hat: "frostcrown", neck: "muffler" });
  });

  it("respects the admin switches without wiping the choice", () => {
    const s = setCosmetic(marked(30), "hat", "bobble");
    expect(visibleHat(s, { hatsOff: ["bobble"] })).toBe(null);
    expect(visibleHat(s, { wardrobe: false })).toBe(null);
    expect(visibleNeckwear(setCosmetic(s, "neck", "muffler"), { wardrobe: false })).toBe(null);
    expect(s.cosmetics.hat).toBe("bobble");
  });

  it("keeps the new keys through normalize", () => {
    const raw = { ...adopted(), cosmetics: { accessory: true, hat: "bobble", neck: "muffler" } };
    expect(normalize(raw).cosmetics).toMatchObject({ hat: "bobble", neck: "muffler" });
  });

  it("shows a friend's winter pieces, which the server cannot verify", () => {
    expect(friendCosmetics({ hat: "frostcrown", neck: "muffler" }, { level: 1, tier: 0 }))
      .toMatchObject({ hat: "frostcrown", neck: "muffler" });
    expect(friendCosmetics({ hat: "crown" }, { level: 1 }).hat).toBe(null);
  });
});

describe("requirement text and reward lists", () => {
  it("says winter moments, with progress when there is a count", () => {
    expect(neckwearRequirement("muffler")).toBe("8 winter moments");
    expect(hatRequirement("bobble", 5)).toBe("5 of 18 winter moments");
    expect(hatRequirement("frostcrown", 99)).toBe("30 of 30 winter moments");
  });

  it("never says Level undefined", () => {
    for (const h of HATS) expect(hatRequirement(h.key)).not.toContain("undefined");
    for (const n of NECKWEAR) expect(neckwearRequirement(n.key)).not.toContain("undefined");
    expect(COATS.every(c => !c.moments)).toBe(true);
  });

  it("leaves what is next and the roadmap to XP rewards", () => {
    // Same XP, once from class marks and once from keys that are not moments.
    let other = adopted();
    for (let i = 0; i < 30; i++) other = award(other, keyFor.deadline(`x${i}`), 32, day("2026-12-28"));
    expect(nextUnlockFor(marked(30))).toEqual(nextUnlockFor(other));
    for (const xp of [0, 900, 3000, 5300, 7000, 100000]) {
      const s = { ...adopted(), grantedXp: xp };
      expect(WINTER).not.toContain(nextUnlockFor(s)?.key);
      const labels = unlockRoadmap(s).flatMap(g => g.rewards.map(r => r.label));
      for (const l of ["Knitted muffler", "Bobble hat", "Frost crown"]) expect(labels).not.toContain(l);
      for (const g of unlockRoadmap(s)) expect(Number.isFinite(g.at)).toBe(true);
    }
  });

  it("stops listing unearned pieces once the season is over", () => {
    const item = HATS.find(h => h.key === "bobble");
    expect(isObtainable(item, false, day(WINTER_SEASON.end))).toBe(true);
    expect(isObtainable(item, false, day("2027-02-01"))).toBe(false);
    expect(isObtainable(item, true, day("2027-02-01"))).toBe(true);
    expect(isObtainable(HATS[0], false, day("2027-02-01"))).toBe(true);
    expect([isWinterSeason(day("2026-12-22")), isWinterSeason(day(WINTER_SEASON.start)), isWinterSeason(day("2027-02-01"))])
      .toEqual([false, true, false]);
  });
});

describe("wardrobe", () => {
  const view = (state, iso) => renderToStaticMarkup(
    <PetWardrobe current={getPetByKey("cat")} petName="Mochi" hat={null} neck={null} coat={null} stage="grown" accessoryOn
      earnedHats={new Set(hatsFor(state))} earnedNeck={new Set(neckwearFor(state))} earnedCoats={new Set(coatsFor(state))}
      hatsOff={[]} moments={winterMoments(state)} now={day(iso)} onChange={() => {}} />);
  const LINE = "Mark your classes or finish focus sessions until 31 January to earn winter pieces.";

  it("shows progress and the season line during the season", () => {
    const html = view(marked(5), "2027-01-10");
    expect(html).toContain("5 of 18 winter moments");
    expect(html).toContain("5 of 30 winter moments");
    expect(html).toContain(LINE);
  });

  it("lists winter pieces first in season and last afterwards", () => {
    const other = HATS.find((item) => !item.moments).label;
    const inSeason = view(marked(18), "2027-01-10");
    const after = view(marked(18), "2027-02-10");
    expect(inSeason.indexOf("Bobble hat")).toBeGreaterThan(-1);
    expect(inSeason.indexOf("Bobble hat")).toBeLessThan(inSeason.indexOf(other));
    expect(after.indexOf("Bobble hat")).toBeGreaterThan(after.indexOf(other));
  });

  it("keeps only the earned pieces afterwards", () => {
    const html = view(marked(18), "2027-02-10");
    expect(html).toContain("Bobble hat");
    expect(html).not.toContain("Frost crown");
    expect(html).not.toContain(LINE);
  });

  it("has art for all three", () => {
    expect(renderToStaticMarkup(<PetNeckwear neck="muffler" />)).toContain("<svg");
    expect(renderToStaticMarkup(<PetHat hat="bobble" />)).toContain("<svg");
    expect(renderToStaticMarkup(<PetHat hat="frostcrown" />)).toContain("<svg");
  });
});
