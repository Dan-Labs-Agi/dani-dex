import { describe, expect, it } from "vitest";
import { aim, appNamed, contains, describeElements, element, findElement, likely, named } from "./elements";

const card = element("Anna Rao Our new office is open", 0, 200, 1000, 600);
const like = element("Like", 0, 560, 250, 600);
const otherLike = element("Like", 0, 900, 250, 940);
const post = element("Post", 850, 40, 980, 80);
const start = element("Start a post", 100, 100, 900, 140);
const screen = [card, like, otherLike, post, start];

describe("elements", () => {
  it("lets the name beat the guessed point", () => {
    expect(findElement(screen, "post", 300, 500)).toBe(post);
    expect(findElement(screen, "Like", 200, 850)).toBe(otherLike);
  });

  it("counts part of a name only nearby", () => {
    expect(findElement(screen, "Start a", 400, 130)).toBe(start);
    expect(findElement(screen, "office", 900, 950)).toBeNull();
    for (const button of ["Search", "", "★"]) expect(findElement(screen, button, 500, 500)).toBeNull();
  });

  it("finds the likely button for a guessed name", () => {
    const tab = element("Search, Tab 2 of 4", 250, 900, 500, 1000);
    const songs = element("Search songs", 0, 100, 1000, 150);
    expect(likely([tab, songs], "Search", true)).toEqual([tab]);
    expect(likely([songs], "Search", false)).toEqual([]);
    expect(likely([songs, post], "Search", true)).toEqual([songs]);
  });

  it("finds an app by name only when it is clear", () => {
    const apps = [
      ["YouTube", "yt"],
      ["YouTube Music", "ytm"],
      ["Google Maps", "maps"],
      ["Spotify: Music", "sp"],
    ] as const;
    expect(appNamed(apps, "youtube")).toBe("yt");
    expect(appNamed(apps, "YouTube app")).toBe("yt");
    expect(appNamed(apps, "Maps")).toBe("maps");
    expect(appNamed(apps, "Spotify")).toBe("sp");
    for (const app of ["Music", "Zomato", ""]) expect(appNamed(apps, app)).toBeNull();
  });

  it("aims around buttons inside the target", () => {
    expect(aim(screen, post, 0, 0)).toEqual([915, 60]);
    const middle = element("Follow", 400, 350, 600, 450);
    const [x, y] = aim([...screen, middle], card, 500, 400);
    expect(contains(card, x, y)).toBe(true);
    expect(contains(middle, x, y)).toBe(false);
  });

  it("lists from top to bottom, at most forty", () => {
    expect(describeElements([like, post, element("Dark\nmode", 0, 0, 100, 20, { on: true })])).toEqual([
      '"Dark mode", on at 50,10',
      '"Post" at 915,60',
      '"Like" at 125,580',
    ]);
    expect(describeElements(Array.from({ length: 90 }, (_, i) => element(`Item ${i}`, 0, i, 10, i + 2)))).toHaveLength(
      40,
    );
  });

  it("matches a line copied from the list", () => {
    const dark = element("Dark mode", 0, 0, 100, 20, { on: false });
    for (const copy of [
      "Dark mode (off)",
      '"Dark mode"',
      '"Dark mode", off',
      '"Dark mode", off at 50,10',
      " dark mode ",
    ])
      expect(findElement([dark, post], copy, 900, 900), copy).toBe(dark);
    const real = element("Alarm (on)", 0, 0, 100, 20);
    expect(findElement([real], "Alarm (on)", 40, 20)).toBe(real);
  });

  it("matches a shortened name from the list", () => {
    const long = element("A very long title that goes on well past what the list can show in one line", 0, 0, 1000, 50);
    const listed = describeElements([long])[0]?.split('"')[1] ?? "";
    expect(findElement([long], listed, 900, 900)).toBe(long);
    expect(named([long], listed)).toBe(true);
  });
});
