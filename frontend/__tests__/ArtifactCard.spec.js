/**
 * Figure results show the figure: an image as <img>, a PDF in the browser's
 * own PDF viewer (the same way the record page shows it), and a click opens
 * a large view.
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ArtifactCard from "../components/ArtifactSearch/ArtifactCard";

const ROOT = "https://notebook.rcc.uchicago.edu/files/10.1038.paper";
const figure = (image) => ({
  key: `r1:${image}`,
  type: "figure",
  id: "c0",
  label: "Figure 1",
  text: "Zero-phonon line of the NV center.",
  files: [image],
  file_count: 1,
  file_root: ROOT,
  image,
  record: { id: "r1", title: "An NV center in MgO" },
  codes: [],
  linked: [],
  matched: ["caption"],
});

describe("figure results", () => {
  it("shows a PNG figure as an image", () => {
    render(<ArtifactCard result={figure("Figures/Figure1.png")} terms={[]} />);
    expect(screen.getByTestId("figure-preview-image")).toHaveAttribute(
      "src",
      `${ROOT}/Figures/Figure1.png`
    );
  });

  it("shows a PDF figure in the PDF viewer, not a broken image", () => {
    render(<ArtifactCard result={figure("Figures_Tables/Figure1.pdf")} terms={[]} />);
    const pdf = screen.getByTestId("figure-preview-pdf");
    expect(pdf.tagName).toBe("OBJECT");
    expect(pdf).toHaveAttribute("type", "application/pdf");
    expect(pdf.getAttribute("data")).toBe(
      `${ROOT}/Figures_Tables/Figure1.pdf#toolbar=0&navpanes=0&scrollbar=0&view=Fit`
    );
    expect(screen.queryByTestId("figure-preview-image")).not.toBeInTheDocument();
  });

  it("opens a large view with the caption and links", async () => {
    render(<ArtifactCard result={figure("Figures_Tables/Figure1.pdf")} terms={[]} origin="https://x" />);
    await userEvent.setup().click(screen.getByTestId("figure-thumb"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("figure-preview-pdf")).toBeInTheDocument();
    expect(within(dialog).getByText("Zero-phonon line of the NV center.")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Open file" })).toHaveAttribute(
      "href",
      `${ROOT}/Figures_Tables/Figure1.pdf`
    );
  });

  it("scripts keep their kind icon", () => {
    render(
      <ArtifactCard
        result={{ ...figure(""), type: "script", label: "plot.py", image: "", files: ["plot.py"] }}
        terms={[]}
      />
    );
    expect(screen.queryByTestId("figure-thumb")).not.toBeInTheDocument();
  });
});
