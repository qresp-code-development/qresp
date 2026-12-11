/**
 * Explore > "Scripts, figures & data": the search page.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const push = jest.fn();
let query = {};
jest.mock("next/router", () => ({
  useRouter: () => ({
    query,
    isReady: true,
    asPath: "/artifacts",
    push: (...args) => push(...args),
    events: { on: () => {}, off: () => {} },
  }),
}));

jest.mock("axios");
import axios from "axios";

import AuthContext from "../Context/Auth/authContext";
import ArtifactsPage from "../pages/artifacts";

const RESULT = {
  key: "r1:s0",
  type: "script",
  id: "s0",
  label: "plot_ccd.py",
  text: "Fits parabolas and plots the 1D CCD.",
  files: ["scripts/plot_ccd.py"],
  file_count: 1,
  file_root: "https://notebook.rcc.uchicago.edu/files/nv",
  image: "",
  record: { id: "r1", title: "NV center photoluminescence", authors: "Y. Jin", year: "2021" },
  codes: ["Quantum ESPRESSO"],
  linked: [{ id: "c0", type: "figure", label: "Figure 3" }],
  matched: ["description", "file name"],
};

const response = (extra = {}) => ({
  data: {
    query: "ccd",
    total: 1,
    counts: { figure: 0, script: 1, dataset: 0, tool: 0 },
    results: [RESULT],
    codes: [{ name: "Quantum ESPRESSO", records: 1 }],
    indexed: { artifacts: 9, records: 2 },
    smart_available: true,
    ...extra,
  },
});

const renderPage = (auth = { authenticated: false }) =>
  render(
    <AuthContext.Provider value={auth}>
      <ArtifactsPage />
    </AuthContext.Provider>
  );

beforeEach(() => {
  push.mockReset();
  axios.get.mockReset();
  axios.post.mockReset();
  query = {};
  window.sessionStorage.clear();
});

describe("Scripts, figures & data search", () => {
  it("searches the URL's question and shows each result with its record", async () => {
    query = { q: "ccd" };
    axios.get.mockResolvedValue(response());
    renderPage();
    const card = await screen.findByTestId("artifact-result");
    expect(axios.get).toHaveBeenCalledWith("/api/artifacts/search", {
      params: { limit: 20, q: "ccd" },
    });
    expect(within(card).getByText("Script")).toBeInTheDocument();
    expect(within(card).getByText(/NV center photoluminescence/)).toBeInTheDocument();
    expect(within(card).getByText("Matched in description, file name")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "plot_ccd.py" })).toHaveAttribute(
      "href",
      "https://notebook.rcc.uchicago.edu/files/nv/scripts/plot_ccd.py"
    );
    expect(screen.getByTestId("artifact-summary")).toHaveTextContent("1 result for “ccd”");
    expect(screen.getByRole("button", { name: "Scripts (1)" })).toBeInTheDocument();
  });

  it("puts a new question in the URL", async () => {
    axios.get.mockResolvedValue(response({ query: "", results: [], total: 0 }));
    renderPage();
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: /what are you looking for/i }), "band structure");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(push).toHaveBeenCalledWith(
      { pathname: "/artifacts", query: { q: "band structure" } },
      undefined,
      { shallow: true, scroll: false }
    );
  });

  it("says plainly when nothing matches", async () => {
    query = { q: "zzzz" };
    axios.get.mockResolvedValue(response({ total: 0, results: [], counts: {} }));
    renderPage();
    expect(await screen.findByTestId("artifact-empty")).toHaveTextContent("Nothing matches “zzzz” yet");
  });

  it("asks anonymous visitors to sign in for Claude ranking, and never calls it", async () => {
    query = { q: "ccd", smart: "1" };
    axios.get.mockResolvedValue(response());
    renderPage();
    const toggle = await screen.findByTestId("smart-toggle");
    expect(within(toggle).getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("asks for consent before the first Claude ranking", async () => {
    query = { q: "ccd" };
    axios.get.mockResolvedValue(response());
    renderPage({ authenticated: true });
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText(/rank results with claude/i));
    expect(screen.getByText(/rank results with claude\?/i)).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    expect(push).toHaveBeenLastCalledWith(
      { pathname: "/artifacts", query: { q: "ccd", smart: "1" } },
      undefined,
      { shallow: true, scroll: false }
    );
  });

  it("shows Claude's ranking with the reason, after consent", async () => {
    window.sessionStorage.setItem("qresp:artifactSearch:aiConsent", "1");
    query = { q: "ccd", smart: "1" };
    axios.get.mockResolvedValue(response());
    axios.post.mockResolvedValue({
      data: {
        results: [{ ...RESULT, relevance: 3, why: "Fits the two parabolas of a 1D CCD." }],
        others: [],
        terms: ["configuration coordinate diagram"],
        counts: { figure: 0, script: 1, dataset: 0, tool: 0 },
        models: ["us.anthropic.claude-opus-4-6-v1"],
      },
    });
    renderPage({ authenticated: true });
    expect(await screen.findByTestId("artifact-why")).toHaveTextContent(
      "Why it fits: Fits the two parabolas of a 1D CCD."
    );
    expect(axios.post).toHaveBeenCalledWith("/api/assist/rank-artifacts", { consent: true, q: "ccd" });
    expect(screen.getByText("Best match")).toBeInTheDocument();
    expect(screen.getByText(/ranked by Claude Opus 4\.6/)).toBeInTheDocument();
  });

  it("keeps the keyword results when Claude ranking fails", async () => {
    window.sessionStorage.setItem("qresp:artifactSearch:aiConsent", "1");
    query = { q: "ccd", smart: "1" };
    axios.get.mockResolvedValue(response());
    axios.post.mockRejectedValue({ response: { status: 429, data: { error: "Daily limit reached." } } });
    renderPage({ authenticated: true });
    expect(await screen.findByText("Daily limit reached.")).toBeInTheDocument();
    expect(screen.getByTestId("artifact-result")).toBeInTheDocument();
  });

  it("tells an operator when the backend has no search yet", async () => {
    axios.get.mockRejectedValue({ response: { status: 404 } });
    renderPage();
    expect(await screen.findByText(/backend needs a restart/)).toBeInTheDocument();
  });
});
