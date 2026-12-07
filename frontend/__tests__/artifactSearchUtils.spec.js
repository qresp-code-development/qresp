import {
  errorMessage,
  fileLink,
  highlightTerms,
  imageLink,
  keywordParams,
  queryFromSearch,
  rankBody,
  recordHref,
  searchFromQuery,
  splitHighlights,
} from "../Utils/artifactSearch";

describe("search <-> URL", () => {
  it("reads only known values back from the URL", () => {
    expect(searchFromQuery({ q: "ccd", kind: "script", code: "WEST", smart: "1" })).toEqual({
      q: "ccd",
      kind: "script",
      code: "WEST",
      smart: true,
    });
    expect(searchFromQuery({ kind: "secret", q: ["a", "b"] })).toEqual({
      q: "a",
      kind: "",
      code: "",
      smart: false,
    });
  });

  it("writes only what is set", () => {
    expect(queryFromSearch({ q: "  ccd ", kind: "", code: "", smart: false })).toEqual({ q: "ccd" });
    expect(queryFromSearch({ q: "", kind: "figure", code: "WEST", smart: true })).toEqual({
      kind: "figure",
      code: "WEST",
      smart: "1",
    });
  });

  it("builds the two requests", () => {
    expect(keywordParams({ q: "ccd", kind: "script", code: "" }, 20)).toEqual({
      limit: 20,
      q: "ccd",
      kind: "script",
      offset: 20,
    });
    expect(rankBody({ q: " phonons ", kind: "", code: "WEST" })).toEqual({
      consent: true,
      q: "phonons",
      code: "WEST",
    });
  });
});

describe("highlighting", () => {
  it("marks the question's words, not its filler", () => {
    const terms = highlightTerms("give me a script that plots phonons", ["CCD"]);
    expect(terms).toEqual(expect.arrayContaining(["plot", "phonon", "ccd"]));
    expect(terms).not.toContain("script");
    const pieces = splitHighlights("Plots the phonon dispersion and the CCD.", terms);
    expect(pieces.filter((p) => p.hit).map((p) => p.text)).toEqual(["Plots", "phonon", "CCD"]);
    expect(pieces.map((p) => p.text).join("")).toBe("Plots the phonon dispersion and the CCD.");
  });

  it("leaves text alone without terms", () => {
    expect(splitHighlights("abc", [])).toEqual([{ text: "abc", hit: false }]);
  });
});

describe("links", () => {
  const result = {
    file_root: "https://notebook.rcc.uchicago.edu/files/nv",
    image: "figures/ccd 1.png",
    record: { id: "abc" },
  };

  it("opens files and figures from the record's folder", () => {
    expect(fileLink(result, "scripts/plot_ccd.py")).toBe(
      "https://notebook.rcc.uchicago.edu/files/nv/scripts/plot_ccd.py"
    );
    expect(imageLink(result)).toContain("ccd%201.png");
    expect(fileLink({ file_root: "" }, "a.py")).toBe("");
    expect(fileLink(result, "../../etc/passwd")).toBe("");
  });

  it("links the record on this server", () => {
    expect(recordHref(result, "https://localhost:8444")).toEqual({
      pathname: "/paperdetails/abc",
      query: { server: "https://localhost:8444" },
    });
  });
});

describe("errors", () => {
  const err = (status, error) => ({ response: { status, data: error ? { error } : {} } });
  it("says what to do", () => {
    expect(errorMessage(err(401), true)).toMatch(/sign in/i);
    expect(errorMessage(err(429, "limit hit"), true)).toBe("limit hit");
    expect(errorMessage(err(404), false)).toMatch(/restart/);
    expect(errorMessage({}, false)).toMatch(/try again/i);
  });
});
