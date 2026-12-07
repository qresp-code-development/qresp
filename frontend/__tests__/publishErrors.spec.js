import { bySection, fromAjvErrors, fromServerMessage, sectionKeyOf } from "../Utils/publishErrors";

describe("publish errors point at a curator section", () => {
  it("maps record paths to the section that edits them", () => {
    expect(sectionKeyOf(["documentation", "readme"])).toBe("documentation");
    expect(sectionKeyOf(["charts", "3", "caption"])).toBe("figures");
    expect(sectionKeyOf(["reference", "publishedAbstract"])).toBe("reference");
    expect(sectionKeyOf(["info", "fileServerPath"])).toBe("fileserver");
    expect(sectionKeyOf(["info", "insertedBy", "emailId"])).toBe("curator");
    expect(sectionKeyOf(["PIs", "0", "lastName"])).toBe("paperinfo");
    expect(sectionKeyOf(["workflow", "edges"])).toBe("workflow");
    expect(sectionKeyOf(["schema"])).toBe(null);
  });

  it("turns Ajv errors into a section, a field and what to change", () => {
    const [error] = fromAjvErrors([
      { instancePath: "/charts/2/caption", keyword: "pattern", params: { pattern: "x" }, message: "must match pattern" },
    ]);
    expect(error.sectionId).toBe("curate-figures");
    expect(error.message).toMatch(/^Figure 3 caption contains text in a format/);
    const [year] = fromAjvErrors([
      { instancePath: "/reference/year", keyword: "type", params: { type: ["number", "null"] }, message: "must be number,null" },
    ]);
    expect(year.message).toBe("Year must be a number.");
  });

  it("reads the field out of the server's jsonschema message", () => {
    const [error] = fromServerMessage(
      "'two\\nlines' does not match '^(.*)$' Failed validating 'pattern' in schema['properties']['documentation']['properties']['readme'] On instance['documentation']['readme']: 'two\\nlines'"
    );
    expect(error.sectionId).toBe("curate-documentation");
    expect(error.message).toMatch(/^Description contains text/);
    const [author] = fromServerMessage(
      "5 is not of type 'string', 'null' Failed validating 'type' in schema On instance['reference']['authors'][0]['lastName']: 5"
    );
    expect(author.sectionId).toBe("curate-reference");
    expect(author.message).toBe("Authors 1 last name must be text.");
    expect(fromServerMessage("Internal Server Error")).toEqual([]);
  });

  it("groups messages by section", () => {
    const grouped = bySection([
      { sectionId: "curate-figures", message: "a" },
      { sectionId: "curate-figures", message: "b" },
      { sectionId: null, message: "c" },
    ]);
    expect(grouped).toEqual({ "curate-figures": ["a", "b"], _record: ["c"] });
  });
});
