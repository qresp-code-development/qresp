import { render, screen } from "@testing-library/react";

import Summary from "../components/Paper/Summary";
import { TableSearchContext } from "../components/Table/TableSearch";
import AuthContext from "../Context/Auth/authContext";
import { CODE_HOST, ELSEWHERE, fileServerOf } from "../Utils/fileServers";

const RCC_ROOT = "https://notebook.rcc.uchicago.edu/files";
const NERSC_ROOT = "https://portal.nersc.gov/cfs/m542/qresp";

describe("fileServerOf", () => {
  it("names the configured file server a folder is on", () => {
    expect(fileServerOf(RCC_ROOT + "/10.1021.x")).toBe("rcc");
    expect(fileServerOf(NERSC_ROOT + "/test-record/")).toBe("nersc");
    expect(fileServerOf(NERSC_ROOT)).toBe("nersc");
  });

  it("ignores the scheme and case of the host", () => {
    expect(fileServerOf("http://Notebook.RCC.uchicago.edu/files/x")).toBe("rcc");
  });

  it("does not match a different NERSC project or a look-alike path", () => {
    expect(fileServerOf("https://portal.nersc.gov/cfs/m4420/folder1")).toBe(ELSEWHERE);
    expect(fileServerOf(NERSC_ROOT + "-other/x")).toBe(ELSEWHERE);
  });

  it("tells code repositories and empty paths apart", () => {
    expect(fileServerOf("https://github.com/o/r/blob/abc123")).toBe(CODE_HOST);
    expect(fileServerOf("")).toBe(ELSEWHERE);
    expect(fileServerOf(undefined)).toBe(ELSEWHERE);
  });
});

const card = (overrides) =>
  render(
    <AuthContext.Provider value={{ authenticated: false, loading: false }}>
      <TableSearchContext.Provider value={{ query: "", setQuery: () => {} }}>
        <Summary
          rowdata={{
            _Search__id: "p1",
            _Search__title: "My Paper",
            _Search__authors: "A. Author",
            _Search__tags: [],
            _Search__year: 2020,
            _Search__server: "https://localhost:8444",
            ...overrides,
          }}
        />
      </TableSearchContext.Provider>
    </AuthContext.Provider>
  );

describe("the file server tag on an explorer card", () => {
  it("says NERSC or RCC", () => {
    card({ _Search__fileServerPath: NERSC_ROOT + "/test-record" });
    expect(screen.getByTestId("record-file-server-badge")).toHaveTextContent("NERSC");
  });

  it("says RCC for an RCC folder", () => {
    card({ _Search__fileServerPath: RCC_ROOT + "/x" });
    expect(screen.getByTestId("record-file-server-badge")).toHaveTextContent("RCC");
  });

  it("shows no tag for a repository or a record without a folder", () => {
    card({ _Search__fileServerPath: "https://github.com/o/r/blob/abc" });
    expect(screen.queryByTestId("record-file-server-badge")).toBeNull();
  });
});
