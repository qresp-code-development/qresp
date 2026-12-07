/**
 * Back from a record, and the order Explore opens in.
 *
 * The reported failure: opening a record and pressing Back showed
 * "Showing 0 of 72 Records Available". The keyword filter was state set from
 * a 350 ms timer that captured the rows of the render that scheduled it --
 * the empty list Explore shows while it loads. On Back the records came from
 * the browser cache inside those 350 ms, and the timer then replaced them
 * with that empty list. The filtered list is now derived from the current
 * rows, and the view (filters, keyword, sort, page) is kept per history entry
 * so Back shows the list as it was left.
 *
 * And Explore opens newest-curated first, so a curator who has just
 * published sees their record at the top.
 */
import { render, screen, act, fireEvent } from "@testing-library/react";

jest.mock("next/router", () => ({
  useRouter: () => ({
    reload: jest.fn(),
    push: jest.fn(),
    events: { on: () => {}, off: () => {} },
  }),
}));

jest.mock("axios");
import axios from "axios";

import RecordTable from "../components/Table/Table";
import AlertContext from "../Context/Alert/alertContext";
import LoadingContext from "../Context/Loading/loadingContext";
import ServerContext from "../Context/Servers/serverContext";
import Search from "../pages/search";
import { curationTime } from "../Utils/recordSources";

const ALPHA = "https://alpha.example.org";

// An ObjectId whose first four bytes are the given time.
const idAt = (isoDate, suffix = "0000000000000001") =>
  Math.floor(Date.parse(isoDate) / 1000).toString(16).padStart(8, "0") + suffix;

const PAPER = (id, title, extra = {}) => ({
  _Search__id: id,
  _Search__title: title,
  _Search__authors: "Ada Lovelace",
  _Search__tags: ["dft"],
  _Search__year: 2024,
  _Search__abstract: "",
  _Search__doi: "",
  _Search__collections: [],
  ...extra,
});

const serve = (papers) =>
  axios.get.mockImplementation((url) => {
    const [, endpoint] = url.split("/api/");
    return Promise.resolve({ data: endpoint === "search" ? papers : [] });
  });

const renderSearch = async () => {
  const view = render(
    <AlertContext.Provider value={{ setAlert: jest.fn(), unsetAlert: jest.fn() }}>
      <LoadingContext.Provider value={{ showLoader: jest.fn(), hideLoader: jest.fn() }}>
        <ServerContext.Provider value={{ setSelected: jest.fn(), selected: [ALPHA] }}>
          <Search selectedservers={[ALPHA]} />
        </ServerContext.Provider>
      </LoadingContext.Provider>
    </AlertContext.Provider>
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  return view;
};

// Titles in the order they are on screen.
const titlesShown = (titles) =>
  screen
    .getAllByText(new RegExp(`^(${titles.join("|")})$`))
    .map((node) => node.textContent);

describe("the keyword filter never goes stale", () => {
  const columns = [
    {
      label: "Title",
      name: "title",
      view: null,
      options: { sort: true, searchable: true, value: (d) => d },
    },
  ];
  const rows = [{ title: "One" }, { title: "Two" }, { title: "Three" }];

  afterEach(() => jest.useRealTimers());

  it("keeps rows that arrive within the search debounce of mounting", () => {
    jest.useFakeTimers();
    const { rerender } = render(<RecordTable rows={[]} columns={columns} />);
    // The records answer from cache, well inside 350 ms.
    act(() => jest.advanceTimersByTime(50));
    rerender(<RecordTable rows={rows} columns={columns} />);
    act(() => jest.advanceTimersByTime(1000));
    expect(screen.getByTestId("record-count")).toHaveTextContent("3 Records Available");
    expect(screen.queryByText(/Showing 0 of/)).toBeNull();
  });

  it("still filters what is typed, against the current rows", () => {
    jest.useFakeTimers();
    const { rerender } = render(<RecordTable rows={rows.slice(0, 2)} columns={columns} />);
    fireEvent.change(screen.getByRole("textbox", { name: /search records by keyword/i }), {
      target: { value: "t" },
    });
    act(() => jest.advanceTimersByTime(400));
    expect(screen.getByTestId("record-count")).toHaveTextContent("Showing 1 of 2 Records Available");
    // New rows are filtered by the same query, not shown unfiltered.
    rerender(<RecordTable rows={rows} columns={columns} />);
    expect(screen.getByTestId("record-count")).toHaveTextContent("Showing 2 of 3 Records Available");
  });

  it("returns to the page the reader left", () => {
    window.scrollTo = jest.fn();
    const many = Array.from({ length: 15 }, (_, i) => ({ title: `Row ${i + 1}` }));
    const first = render(<RecordTable rows={many} columns={columns} persistKey="t" />);
    act(() => {
      screen.getAllByRole("button", { name: "Go to page 2" })[0].click();
    });
    expect(screen.getByText("Row 15")).toBeInTheDocument();
    first.unmount();

    // Back: the page mounts empty while it loads, then the rows arrive.
    const { rerender } = render(<RecordTable rows={[]} columns={columns} persistKey="t" />);
    rerender(<RecordTable rows={many} columns={columns} persistKey="t" />);
    expect(screen.getByText("Row 15")).toBeInTheDocument();
    expect(screen.queryByText("Row 1")).toBeNull();
  });
});

describe("when a record was curated", () => {
  it("is the time the server states, when it states one", () => {
    expect(
      curationTime({ _Search__id: "x", _Search__curated_at: "2026-12-01T10:00:00+00:00" })
    ).toBe(Date.parse("2026-12-01T10:00:00Z"));
  });

  it("is read from the ObjectId on a record from an older node", () => {
    expect(curationTime({ _Search__id: idAt("2019-05-01T00:00:00Z") })).toBe(
      Date.parse("2019-05-01T00:00:00Z")
    );
  });

  it("is 0, sorting last, when it cannot be known", () => {
    expect(curationTime({ _Search__id: "rec01" })).toBe(0);
    expect(curationTime({})).toBe(0);
  });
});

describe("Explore", () => {
  beforeEach(() => jest.clearAllMocks());

  const records = [
    PAPER(idAt("2020-01-01T00:00:00Z"), "Old curation", { _Search__year: 2025 }),
    PAPER(idAt("2026-12-01T00:00:00Z"), "Just curated", { _Search__year: 2001 }),
    PAPER("legacy-id", "Unknown curation", { _Search__year: 2024 }),
    PAPER(idAt("2023-06-01T00:00:00Z"), "Repo record", {
      _Search__year: 2023,
      _Search__work_type: "software",
    }),
  ];
  const titles = ["Old curation", "Just curated", "Unknown curation", "Repo record"];

  it("opens newest-curated first, whatever the publication year", async () => {
    serve(records);
    await renderSearch();
    expect(titlesShown(titles)).toEqual([
      "Just curated",
      "Repo record",
      "Old curation",
      "Unknown curation",
    ]);
    expect(screen.getByRole("combobox", { name: /sort by/i })).toHaveTextContent("Curation date");
  });

  it("shows the same results after going to a record and back", async () => {
    serve(records);
    const first = await renderSearch();
    act(() => {
      screen.getByRole("button", { name: /^Published papers/ }).click();
    });
    fireEvent.change(screen.getByRole("textbox", { name: /search records by keyword/i }), {
      target: { value: "curation" },
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    // "Just curated" does not contain "curation"; the code repository is
    // filtered out by type.
    expect(screen.getByTestId("record-count")).toHaveTextContent("Showing 2 of 3 Records Available");
    first.unmount();

    await renderSearch();
    expect(screen.getByRole("button", { name: /^Published papers/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("textbox", { name: /search records by keyword/i })).toHaveValue(
      "curation"
    );
    const count = screen.getByTestId("record-count");
    expect(count).toHaveTextContent("Showing 2 of 3 Records Available");
    expect(screen.queryAllByText("Repo record")).toHaveLength(0);
    expect(screen.queryAllByText("Just curated")).toHaveLength(0);
  });
});
