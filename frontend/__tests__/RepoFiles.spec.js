// Any record -- a paper, report, dataset or other work, not only code -- can
// keep its figures, data and scripts in a GitHub or GitLab repository instead
// of an RCC/NERSC folder. Qresp pins the repository to one commit and stores
// the pinned .../blob/<commit> root as the record's file server path.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("axios");
import axios from "axios";

jest.mock("../Utils/Scraper", () => ({ getList: jest.fn() }));

import { analyzeRepoFiles, pinRepoFiles, repoFilesOf, repoLinkOf, shortCommit } from "../Utils/repoLookup";
import { FILES_HOST_KEYS, filesHostOf } from "../Utils/workTypes";
import { CODE_HOST, fileServerOf } from "../Utils/fileServers";
import { rawFileUrl } from "../Utils/fileServerUrl";

import FileServerInfoForm from "../components/CuratorForms/FileServerInfoForm";
import FileServerInfo from "../components/Paper/FileServer";
import AboutRecord from "../components/Paper/AboutRecord";
import Summary from "../components/Paper/Summary";
import FolderAnalysis from "../components/CuratorElements/FolderAnalysis";
import GuidedSetup from "../components/CuratorElements/GuidedSetup";
import { TableSearchContext } from "../components/Table/TableSearch";
import ServerContext from "../Context/Servers/serverContext";
import AlertContext from "../Context/Alert/alertContext";
import SourceTreeContext from "../Context/SourceTree/SourceTreeContext";
import LoadingContext from "../Context/Loading/loadingContext";
import CuratorContext from "../Context/Curator/curatorContext";
import AuthContext from "../Context/Auth/authContext";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const ROOT = `https://github.com/org/paper-data/blob/${SHA}`;
const NESTED = `${ROOT}/paper%202024`;
const GITLAB_ROOT = `https://gitlab.com/group/sub/proj/-/blob/${SHA}`;
const RCC = "https://notebook.rcc.uchicago.edu/files";

afterEach(() => jest.resetAllMocks());

describe("a pinned repository root", () => {
  it("is read back into its host, repository, commit and folder", () => {
    expect(repoFilesOf(ROOT)).toMatchObject({
      host: "github",
      hostLabel: "GitHub",
      path: "org/paper-data",
      url: "https://github.com/org/paper-data",
      commit: SHA,
      folder: "",
      treeUrl: `https://github.com/org/paper-data/tree/${SHA}`,
    });
    expect(repoFilesOf(NESTED)).toMatchObject({ folder: "paper 2024" });
    expect(repoFilesOf(GITLAB_ROOT)).toMatchObject({
      hostLabel: "GitLab",
      path: "group/sub/proj",
      treeUrl: `https://gitlab.com/group/sub/proj/-/tree/${SHA}`,
    });
    expect(repoFilesOf(`${RCC}/x`)).toBeNull();
    expect(repoFilesOf("https://github.com/org/paper-data")).toBeNull();
    expect(repoFilesOf("")).toBeNull();
  });

  it("gives the link to type again and a short commit", () => {
    expect(repoLinkOf(ROOT)).toBe("https://github.com/org/paper-data");
    expect(repoLinkOf(NESTED)).toBe(`https://github.com/org/paper-data/tree/${SHA}/paper%202024`);
    expect(shortCommit(SHA)).toBe("0123456");
    expect(shortCommit("v1.0")).toBe("v1.0");
  });

  it("says where the files are, for any kind of record", () => {
    expect(FILES_HOST_KEYS).toEqual(["fileserver", "repository"]);
    expect(filesHostOf(ROOT)).toBe("repository");
    expect(filesHostOf(`${RCC}/x`)).toBe("fileserver");
    expect(filesHostOf("")).toBe("fileserver");
    // Explore's "Files on" filter already files it under GitHub / GitLab.
    expect(fileServerOf(NESTED)).toBe(CODE_HOST);
    // Figures are drawn from the raw file at that commit.
    expect(rawFileUrl(`${ROOT}/charts/fig1/preview.png`)).toBe(
      `https://raw.githubusercontent.com/org/paper-data/${SHA}/charts/fig1/preview.png`
    );
  });
});

describe("asking the backend", () => {
  it("pins without reading, with the ref only when one is given", async () => {
    axios.post.mockResolvedValue({ data: { root: ROOT } });
    await expect(pinRepoFiles({ url: " https://github.com/org/paper-data ", ref: "", workType: "report" }))
      .resolves.toEqual({ root: ROOT });
    expect(axios.post).toHaveBeenCalledWith("/api/curation/analyze-repo", {
      url: "https://github.com/org/paper-data",
      work_type: "report",
      pin_only: true,
    });
    await pinRepoFiles({ url: "https://github.com/org/paper-data", ref: " v1.0 " });
    expect(axios.post).toHaveBeenLastCalledWith("/api/curation/analyze-repo", {
      url: "https://github.com/org/paper-data",
      ref: "v1.0",
      work_type: "paper",
      pin_only: true,
    });
  });

  it("passes the backend's reason on", async () => {
    axios.post.mockRejectedValue({ response: { data: { error: "No branch, tag or commit named \"v9\" was found in that repository." } } });
    await expect(pinRepoFiles({ url: "https://github.com/org/paper-data", ref: "v9" })).rejects.toThrow(/named "v9"/);
  });

  it("reads a record's repository with its work type", async () => {
    axios.post.mockResolvedValue({ data: { root: ROOT } });
    await analyzeRepoFiles({ url: ROOT, workType: "dataset" });
    expect(axios.post).toHaveBeenCalledWith("/api/curation/analyze-repo", { url: ROOT, work_type: "dataset" });
  });
});

describe("the full form's file location", () => {
  const renderForm = (curator = {}) => {
    const setFileServerPath = jest.fn();
    const editor = jest.fn();
    render(
      <ServerContext.Provider value={{ httpServers: [{ label: "RCC", value: RCC }], setSelectedHttp: jest.fn() }}>
        <AlertContext.Provider value={{ setAlert: jest.fn() }}>
          <SourceTreeContext.Provider
            value={{ setTree: jest.fn(), openSelector: jest.fn(), setSaveMethod: jest.fn(), setConfirmLabel: jest.fn() }}
          >
            <LoadingContext.Provider value={{ showLoader: jest.fn(), hideLoader: jest.fn() }}>
              <CuratorContext.Provider value={{ fileServerPath: "", setFileServerPath, workType: "paper", ...curator }}>
                <FileServerInfoForm editor={editor} />
              </CuratorContext.Provider>
            </LoadingContext.Provider>
          </SourceTreeContext.Provider>
        </AlertContext.Provider>
      </ServerContext.Provider>
    );
    return { setFileServerPath, editor };
  };

  it("pins a GitHub repository at a tag and saves the pinned root", async () => {
    const user = userEvent.setup();
    axios.post.mockResolvedValue({ data: { root: ROOT, repo: { commit: SHA } } });
    const { setFileServerPath, editor } = renderForm();
    await user.click(screen.getByRole("radio", { name: /github or gitlab/i }));
    await user.type(screen.getByLabelText(/repository link/i), "https://github.com/org/paper-data");
    await user.type(screen.getByLabelText(/branch, tag or commit/i), "v1.0");
    await user.click(screen.getByRole("button", { name: /^pin$/i }));
    await waitFor(() => expect(screen.getByTestId("selected-folder")).toHaveTextContent(ROOT));
    expect(axios.post).toHaveBeenCalledWith("/api/curation/analyze-repo", {
      url: "https://github.com/org/paper-data",
      ref: "v1.0",
      work_type: "paper",
      pin_only: true,
    });
    expect(screen.getByTestId("selected-repo")).toHaveTextContent("pinned to commit 0123456");
    // Nothing is committed until Save, as for a folder.
    expect(setFileServerPath).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /save file server/i }));
    expect(setFileServerPath).toHaveBeenCalledWith(ROOT);
    expect(editor).toHaveBeenCalled();
  });

  it("explains a repository that could not be pinned and keeps the selection", async () => {
    const user = userEvent.setup();
    axios.post.mockRejectedValue({ response: { data: { error: "No public repository was found at that link." } } });
    renderForm({ fileServerPath: `${RCC}/kept` });
    await user.click(screen.getByRole("radio", { name: /github or gitlab/i }));
    await user.clear(screen.getByLabelText(/repository link/i));
    await user.type(screen.getByLabelText(/repository link/i), "https://github.com/org/missing");
    await user.click(screen.getByRole("button", { name: /^pin$/i }));
    expect(await screen.findByTestId("repo-pin-error")).toHaveTextContent("No public repository");
    expect(screen.getByTestId("selected-folder")).toHaveTextContent(`${RCC}/kept`);
  });

  it("reopens a saved repository on the repository option", () => {
    renderForm({ fileServerPath: ROOT });
    expect(screen.getByRole("radio", { name: /github or gitlab/i })).toBeChecked();
    expect(screen.getByLabelText(/repository link/i)).toHaveValue("https://github.com/org/paper-data");
  });
});

describe("a record whose files are in a repository", () => {
  it("names the repository and commit in its file section", () => {
    render(<FileServerInfo fileserverpath={NESTED} defaultOpen={true} />);
    expect(screen.getByText(/GitHub repository/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /org\/paper-data\/paper 2024 @ 0123456/ })).toHaveAttribute(
      "href",
      `https://github.com/org/paper-data/tree/${SHA}/paper%202024`
    );
  });

  it("says so under About this record", () => {
    axios.get.mockResolvedValue({ data: {} });
    render(<AboutRecord paperId="p1" curator={{}} fileServerPath={ROOT} />);
    expect(screen.getByTestId("data-location-text")).toHaveTextContent(
      "Files for this record are in a GitHub repository, at commit 0123456"
    );
    expect(screen.getByRole("link", { name: "org/paper-data" })).toHaveAttribute(
      "href",
      `https://github.com/org/paper-data/tree/${SHA}`
    );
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

  it("is tagged with its host on Explore", () => {
    card({ _Search__fileServerPath: ROOT });
    expect(screen.getByTestId("record-files-repo-badge")).toHaveTextContent("GitHub");
    expect(screen.queryByTestId("record-file-server-badge")).toBeNull();
  });

  it("but a code record is not: its type badge already says Code", () => {
    card({ _Search__fileServerPath: ROOT, _Search__work_type: "software" });
    expect(screen.queryByTestId("record-files-repo-badge")).toBeNull();
  });

  it("an RCC folder keeps its RCC tag", () => {
    card({ _Search__fileServerPath: `${RCC}/x` });
    expect(screen.queryByTestId("record-files-repo-badge")).toBeNull();
    expect(screen.getByTestId("record-file-server-badge")).toHaveTextContent("RCC");
  });

  it("is imported from the repository in the detailed import", async () => {
    const user = userEvent.setup();
    axios.post.mockResolvedValue({ data: { root: ROOT, candidates: { charts: [], datasets: [], scripts: [], tools: [] } } });
    render(
      <AlertContext.Provider value={{ setAlert: jest.fn() }}>
        <CuratorContext.Provider value={{ fileServerPath: ROOT, workType: "report", addMany: jest.fn() }}>
          <FolderAnalysis />
        </CuratorContext.Provider>
      </AlertContext.Provider>
    );
    await user.click(screen.getByRole("button", { name: /analyze the repository/i }));
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith("/api/curation/analyze-repo", { url: ROOT, work_type: "report" })
    );
    expect(axios.post).not.toHaveBeenCalledWith("/api/curation/analyze-folder", expect.anything());
  });
});

describe("the guided setup for a paper whose files are in a repository", () => {
  // The guided setup looks the paper up on arXiv (and more) as soon as it
  // opens; every request it makes gets an empty answer unless a test says
  // otherwise. (Without this the automock returns undefined and `.then` throws.)
  beforeEach(() => {
    axios.post.mockResolvedValue({ data: {} });
    axios.get.mockResolvedValue({ data: {} });
  });

  const blank = {
    workType: "paper",
    curatorInfo: { firstName: "", middleName: "", lastName: "", emailId: "", affiliation: "" },
    referenceInfo: { doi: "", title: "A paper title" },
    paperInfo: { tags: [], collections: [], PIs: "" },
    fileServerPath: "",
    charts: [],
    datasets: [],
    scripts: [],
    tools: [],
    heads: [],
    workflow: { nodes: [], edges: [] },
  };
  const signedIn = { loading: false, authenticated: true, user: { email: "a@b.c", name: "" } };
  const analysis = {
    root: ROOT,
    layout: "folder",
    structure_mode: "standard",
    repo: { host: "github", path: "org/paper-data", commit: SHA, branch: "v1.0", ref: "v1.0", files_base: ROOT },
    warnings: [],
    candidates: {
      charts: [
        { id: "chart-0", label: "charts/fig1", proposal: { imageFile: "charts/fig1/preview.png", number: "1", caption: "", properties: [], files: [] } },
      ],
      datasets: [{ id: "dataset-0", label: "datasets/bands", proposal: { files: ["datasets/bands"], readme: "" } }],
      scripts: [{ id: "script-0", label: "scripts/plot.py", proposal: { files: ["scripts/plot.py"], readme: "" } }],
      tools: [],
    },
    suggestions: { numbers: {}, links: [] },
  };

  const renderSetup = (state = blank, auth = signedIn) => {
    const curator = {
      ...state,
      resetVersion: 0,
      metadata: state,
      prefillCuratorInfo: jest.fn(),
      collectDraftState: jest.fn(() => state),
      setAll: jest.fn(),
      remountForms: jest.fn(),
      importBundle: jest.fn(),
      cacheRccAnalysis: jest.fn(),
      edit: jest.fn(),
      setFileServerPath: jest.fn(),
    };
    const tree = (value) => (
      <AuthContext.Provider value={auth}>
        <CuratorContext.Provider value={value}>
          <GuidedSetup />
        </CuratorContext.Provider>
      </AuthContext.Provider>
    );
    const { rerender } = render(tree(curator));
    // The real context updates after setAll; this stand-in is told to.
    curator.rerenderWith = (changes) => rerender(tree({ ...curator, ...changes }));
    return curator;
  };

  it("offers a repository instead of a file server folder", async () => {
    const user = userEvent.setup();
    renderSetup();
    expect(screen.getByTestId("files-host-fileserver")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText(/folder address/i)).toBeInTheDocument();
    await user.click(screen.getByTestId("files-host-repository"));
    expect(screen.getByTestId("guided-files-repo-input")).toBeInTheDocument();
    expect(screen.getByTestId("guided-files-repo-ref")).toBeInTheDocument();
    expect(screen.queryByLabelText(/folder address/i)).not.toBeInTheDocument();
    expect(screen.getByText(/available once the repository is read in step 3/i)).toBeInTheDocument();
  });

  it("reads the repository at the named ref, pins it and proposes its figures, data and scripts", async () => {
    const user = userEvent.setup();
    axios.post.mockImplementation((url) =>
      url === "/api/curation/analyze-repo" ? Promise.resolve({ data: analysis }) : Promise.resolve({ data: {} })
    );
    const curator = renderSetup();
    await user.click(screen.getByTestId("files-host-repository"));
    await user.type(screen.getByTestId("guided-files-repo-input"), "https://github.com/org/paper-data");
    await user.type(screen.getByTestId("guided-files-repo-ref"), "v1.0");
    await user.click(screen.getByTestId("guided-files-repo-read"));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith("/api/curation/analyze-repo", {
        url: "https://github.com/org/paper-data",
        ref: "v1.0",
        work_type: "paper",
      })
    );
    // The pinned root is the record's file path root.
    await waitFor(() =>
      expect(curator.setAll).toHaveBeenCalledWith(expect.objectContaining({ fileServerPath: ROOT }))
    );
    expect(curator.cacheRccAnalysis).toHaveBeenCalledWith(ROOT, analysis);
    expect(axios.post).not.toHaveBeenCalledWith("/api/curation/analyze-folder", expect.anything());
    expect(axios.post).not.toHaveBeenCalledWith("/api/curation/locate-folder", expect.anything());

    // The context now holds the pinned root: the summary shows it and the
    // import step offers what was read, without reading it a second time.
    curator.rerenderWith({ fileServerPath: ROOT });
    expect(await screen.findByTestId("guided-files-repo-summary")).toHaveTextContent("org/paper-data");
    expect(axios.post.mock.calls.filter(([url]) => url === "/api/curation/analyze-repo")).toHaveLength(1);
    await user.click(await screen.findByRole("button", { name: /add 3 items to the record/i }));
    const [records] = curator.importBundle.mock.calls[0];
    expect(records.map((r) => r.list).sort()).toEqual(["charts", "datasets", "scripts"]);
  });

  it("explains a repository that could not be read", async () => {
    const user = userEvent.setup();
    axios.post.mockImplementation((url) =>
      url === "/api/curation/analyze-repo"
        ? Promise.reject({ response: { data: { error: "No public repository was found at that link." } } })
        : Promise.resolve({ data: {} })
    );
    const curator = renderSetup();
    await user.click(screen.getByTestId("files-host-repository"));
    await user.type(screen.getByTestId("guided-files-repo-input"), "https://github.com/org/missing");
    await user.click(screen.getByTestId("guided-files-repo-read"));
    expect(await screen.findByText("No public repository was found at that link.")).toBeInTheDocument();
    expect(curator.setAll).not.toHaveBeenCalled();
  });

  it("shows a saved repository and re-reads it at its own commit", async () => {
    axios.post.mockImplementation((url) =>
      url === "/api/curation/analyze-repo" ? Promise.resolve({ data: analysis }) : Promise.resolve({ data: {} })
    );
    renderSetup({ ...blank, fileServerPath: ROOT });
    expect(screen.getByTestId("files-host-repository")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("guided-files-repo-summary")).toHaveTextContent("GitHub: org/paper-data");
    expect(screen.getByText("commit 0123456")).toBeInTheDocument();
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith("/api/curation/analyze-repo", { url: ROOT, work_type: "paper" })
    );
    expect(await screen.findByTestId("guided-repo-notes")).toHaveTextContent("commit 0123456 (v1.0)");
    // The AI reads file server folders only.
    expect(screen.queryByTestId("ai-find")).not.toBeInTheDocument();
  });

  it("asks before re-pointing figures that are already there", async () => {
    const user = userEvent.setup();
    const withFigures = {
      ...blank,
      fileServerPath: `${RCC}/old`,
      charts: [{ id: "c0", imageFile: "fig.png", number: "1", caption: "x", properties: ["k"] }],
    };
    renderSetup(withFigures);
    axios.post.mockClear();
    await user.click(screen.getByTestId("files-host-repository"));
    await user.type(screen.getByTestId("guided-files-repo-input"), "https://github.com/org/paper-data");
    await user.click(screen.getByTestId("guided-files-repo-read"));
    expect(screen.getByText(/already has 1 figure/i)).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalledWith("/api/curation/analyze-repo", expect.anything());
  });

  it("asks a signed-out curator to sign in first", async () => {
    const user = userEvent.setup();
    renderSetup(blank, { loading: false, authenticated: false, user: null });
    await user.click(screen.getByTestId("files-host-repository"));
    await user.type(screen.getByTestId("guided-files-repo-input"), "https://github.com/org/paper-data");
    expect(screen.getByTestId("guided-files-repo-read")).toBeDisabled();
    expect(screen.getByText(/sign in to read a repository/i)).toBeInTheDocument();
  });
});
