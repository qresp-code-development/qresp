// WHICH CURATOR SECTION A PUBLISH ERROR BELONGS TO, IN WORDS A CURATOR READS.
//
// A failed publish used to show the raw schema message
// ("/documentation/readme must match pattern ...") and leave the curator to
// work out where that was. Every error now names the section it is in, the
// field, and what to change; the curator page outlines that section in red
// (PublishErrors context, SectionErrorBox).
//
// Errors arrive in two shapes: Ajv's from the check Publish makes before
// sending ({instancePath, keyword, message, params}), and the server's
// jsonschema message, a string that ends "... On instance['a'][0]['b']: ...".

// Section anchors on pages/curator.js.
export const SECTIONS = {
  curator: { id: "curate-curator", label: "Curator information" },
  reference: { id: "curate-reference", label: "Reference information" },
  fileserver: { id: "curate-fileserver", label: "File server" },
  figures: { id: "curate-figures", label: "Figures, data, scripts and tools" },
  paperinfo: { id: "curate-paperinfo", label: "PIs, collections and keywords" },
  workflow: { id: "curate-workflow", label: "Workflow" },
  documentation: { id: "curate-documentation", label: "Documentation" },
  license: { id: "curate-license", label: "License" },
};

const FILESERVER_INFO_KEYS = new Set([
  "fileServerPath", "serverPath", "downloadPath", "folderAbsolutePath",
  "notebookFile", "notebookPath",
]);

const ARTIFACT_LABEL = {
  charts: "Figure",
  datasets: "Dataset",
  scripts: "Script",
  tools: "Tool",
  heads: "External data",
};

const FIELD_LABEL = {
  readme: "description",
  caption: "caption",
  publishedAbstract: "abstract",
  firstName: "first name",
  middleName: "middle name",
  lastName: "last name",
  emailId: "email",
  fullName: "name",
  abbrevName: "abbreviation",
  imageFile: "image file",
  notebookFile: "notebook file",
  fileServerPath: "file server path",
  PIs: "PIs",
  URLs: "links",
  DOI: "DOI",
};

export const sectionKeyOf = (segments) => {
  const [top, second] = segments;
  switch (top) {
    case "info":
      return FILESERVER_INFO_KEYS.has(second) ? "fileserver" : "curator";
    case "reference":
    case "work_type":
    case "institution":
      return "reference";
    case "charts":
    case "datasets":
    case "scripts":
    case "tools":
    case "heads":
      return "figures";
    case "PIs":
    case "collections":
    case "tags":
      return "paperinfo";
    case "workflow":
      return "workflow";
    case "documentation":
      return "documentation";
    case "license":
      return "license";
    default:
      return null;
  }
};

const humanize = (key) =>
  FIELD_LABEL[key] ||
  String(key)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase();

// "charts/2/caption" -> "Figure 3 caption"; "reference/authors/0/lastName"
// -> "authors 1 last name".
export const fieldLabelOf = (segments) => {
  const words = [];
  segments.forEach((segment, index) => {
    if (/^\d+$/.test(segment)) words.push(String(Number(segment) + 1));
    else if (index === 0 && ARTIFACT_LABEL[segment]) words.push(ARTIFACT_LABEL[segment]);
    // A top-level key is the section the message is shown in; it is only
    // spelled out when it is the whole path ("license", "PIs").
    else if (index > 0 || segments.length === 1) words.push(humanize(segment));
  });
  return words.join(" ").trim();
};

// What to change, by schema keyword.
const adviceFor = (keyword, params = {}, rawMessage = "") => {
  switch (keyword) {
    case "pattern":
      return "contains text in a format that cannot be published (often a line break or a special character). Edit the text and publish again.";
    case "type": {
      const wanted = [].concat(params.type || []).filter((t) => t !== "null");
      if (wanted.includes("number") || wanted.includes("integer"))
        return "must be a number.";
      if (wanted.includes("array")) return "must be a list.";
      if (wanted.includes("string")) return "must be text.";
      return `has the wrong type${wanted.length ? ` (expected ${wanted.join(" or ")})` : ""}.`;
    }
    case "required":
      return `is missing ${params.missingProperty ? `"${humanize(params.missingProperty)}"` : "a value"}. Open the section and save it again.`;
    case "enum":
      return "has a value that is not one of the allowed choices.";
    case "format":
      return `is not a valid ${params.format || "value"}.`;
    case "maxLength":
      return `is too long${params.limit ? ` (at most ${params.limit} characters)` : ""}.`;
    case "minLength":
      return "is too short.";
    default:
      return rawMessage ? `${rawMessage}.` : "could not be published as entered.";
  }
};

const describe = (segments, keyword, params, rawMessage) => {
  const sectionKey = sectionKeyOf(segments);
  const section = sectionKey ? SECTIONS[sectionKey] : null;
  const field = fieldLabelOf(segments);
  const what = field ? field.charAt(0).toUpperCase() + field.slice(1) : "The record";
  return {
    sectionId: section ? section.id : null,
    section: section ? section.label : "Record",
    path: segments.join("/"),
    message: `${what} ${adviceFor(keyword, params, rawMessage)}`,
  };
};

// Ajv errors (Publish.validate) -> [{sectionId, section, path, message}].
export const fromAjvErrors = (errors = []) => {
  const seen = new Set();
  return (errors || [])
    .map((error) => {
      const segments = String(error.instancePath || "")
        .split("/")
        .filter(Boolean)
        .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
      if (error.keyword === "required" && error.params && error.params.missingProperty)
        return describe(segments.length ? segments : [error.params.missingProperty],
          error.keyword, error.params, error.message);
      return describe(segments, error.keyword, error.params, error.message);
    })
    .filter((item) => {
      const key = `${item.path}|${item.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

// The server's jsonschema message (Validate.validatepaper collapses it onto
// one line): "'x' does not match '^...$' Failed validating 'pattern' in
// schema[...] On instance['documentation']['readme']: 'x'".
export const fromServerMessage = (message) => {
  const text = String(message || "");
  const instance = text.match(/On instance((?:\[(?:'[^']*'|"[^"]*"|\d+)\])*)/);
  const keyword = (text.match(/Failed validating '([A-Za-z]+)'/) || [])[1];
  if (!instance && !keyword) return [];
  const segments = [];
  if (instance) {
    const part = /\[(?:'([^']*)'|"([^"]*)"|(\d+))\]/g;
    let m;
    while ((m = part.exec(instance[1])) !== null) segments.push(m[1] ?? m[2] ?? m[3]);
  }
  let params = {};
  if (keyword === "required") {
    const missing = (text.match(/^'([^']+)' is a required property/) || [])[1];
    if (missing) {
      params = { missingProperty: missing };
      if (!segments.length) segments.push(missing);
    }
  }
  if (keyword === "type") {
    const wanted = (text.match(/is not of type ((?:'[a-z]+'(?:, )?)+)/) || [])[1];
    if (wanted) params = { type: wanted.match(/[a-z]+/g) };
  }
  return [describe(segments, keyword, params, "")];
};

// Errors grouped by section anchor, for SectionErrorBox.
export const bySection = (errors = []) =>
  errors.reduce((acc, error) => {
    const key = error.sectionId || "_record";
    (acc[key] = acc[key] || []).push(error.message);
    return acc;
  }, {});
