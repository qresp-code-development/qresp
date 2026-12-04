export default [
  {
    value: "https://notebook.rcc.uchicago.edu/files",
    label: "RCC (https://notebook.rcc.uchicago.edu/files)",
    // Explore's "Files on" filter and the tag on each result.
    short: "RCC",
    full: "UChicago RCC (Midway)",
    isActive: "Yes",
    qresp_maintainer_emails: ["datadev@lists.uchicago.edu"],
  },
  {
    // NERSC Science Gateway folder of the m542 project:
    // /global/cfs/cdirs/m542/www/qresp on NERSC. Files must be world-readable.
    value: "https://portal.nersc.gov/cfs/m542/qresp",
    label: "NERSC (https://portal.nersc.gov/cfs/m542/qresp)",
    short: "NERSC",
    full: "NERSC",
    isActive: "Yes",
    qresp_maintainer_emails: ["datadev@lists.uchicago.edu"],
  },
];
