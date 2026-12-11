import json
from unittest import mock

from project import repoanalysis as ra
from project.tests.test_curation import CurationTestBase

SHA = "a" * 40

NOTEBOOK = json.dumps({"cells": [
    {"cell_type": "markdown", "source": ["# Phonons"]},
    {"cell_type": "code", "source": [
        "import numpy as np\n", "import seaborn as sns\n",
        "fig.savefig('results/phonons.png')\n"]},
]})

FILES = [
    "README.md",
    "requirements.txt",
    "setup.py",
    "mycode/__init__.py",
    "mycode/solver.py",
    "analysis/plot_bands.py",
    "analysis/make_dos.py",
    "analysis/helpers.py",
    "notebooks/phonons.ipynb",
    "paper/fig2_bands.pdf",
    "paper/dos_300K.png",
    "paper/dos_600K.png",
    "results/phonons.png",
    "results/unrelated.png",
    "docs/images/screenshot-ui.png",
    "docs/_static/logo.png",
    "data/si_bands.dat",
    "data/lattice.csv",
    "tests/baseline.png",
    "tests/test_solver.py",
    ".github/workflows/ci.yml",
]

TEXTS = {
    "requirements.txt": "numpy==1.26.4\nmatplotlib>=3.8\nscipy\n",
    "analysis/plot_bands.py": (
        '"""Silicon band structure (Figure 2)."""\n'
        "import numpy as np\n"
        "import matplotlib.pyplot as plt\n"
        "from mycode import solver\n"
        "bands = np.loadtxt('../data/si_bands.dat')\n"
        "plt.savefig('../paper/fig2_bands.pdf')\n"),
    "analysis/make_dos.py": (
        "import matplotlib.pyplot as plt\n"
        "from mpl_toolkits.mplot3d import Axes3D\n"
        "for T in (300, 600):\n"
        "    plt.savefig(f'../paper/dos_{T}K.png')\n"),
    "analysis/helpers.py": "import scipy\nx = 'lattice.csv'\n",
    "notebooks/phonons.ipynb": NOTEBOOK,
    "mycode/solver.py": "import numpy\n",
}

REPO = {"name": "mycode", "version": "v1.2.0",
        "url": "https://github.com/org/mycode"}


def by_label(groups, kind):
    return {c["label"]: c for c in groups[kind]}


class TestParseRepoUrl(CurationTestBase):
    def test_usual_ways_of_writing_a_repository(self):
        for raw in ("https://github.com/org/mycode",
                    "github.com/org/mycode/tree/main/src",
                    "https://www.github.com/org/mycode.git",
                    "git@github.com:org/mycode.git"):
            self.assertEqual(("github.com", "org/mycode"),
                             ra.parse_repo_url(raw), raw)
        self.assertEqual(("gitlab.com", "group/sub/proj"),
                         ra.parse_repo_url(
                             "https://gitlab.com/group/sub/proj/-/tree/main"))

    def test_other_hosts_and_unsafe_paths_are_refused(self):
        for raw in ("", "https://example.org/org/repo", "https://github.com/org",
                    "https://user:pw@github.com/org/repo",
                    "https://github.com:8443/org/repo",
                    "https://github.com/org/re po",
                    "https://gitlab.com/../etc/-/tree"):
            with self.assertRaises(ra.RepoError, msg=raw):
                ra.parse_repo_url(raw)


class TestFigureFirst(CurationTestBase):
    def setUp(self):
        super().setUp()
        self.groups, self.suggestions, self.notes = ra.analyze_repo_tree(
            FILES, TEXTS, REPO)
        self.ids = {c["label"]: c["id"] for kind in self.groups.values()
                    for c in kind}
        self.links = {(l["from"], l["to"], l["type"]): l
                      for l in self.suggestions["links"]}

    def link(self, source, target, kind):
        return self.links.get((self.ids[source], self.ids[target], kind))

    def test_every_png_and_pdf_is_a_figure(self):
        charts = by_label(self.groups, "charts")
        for path in ("paper/fig2_bands.pdf", "paper/dos_300K.png",
                     "paper/dos_600K.png", "results/phonons.png",
                     "results/unrelated.png", "docs/images/screenshot-ui.png"):
            self.assertIn(path, charts)
        # Logos, CI and test baselines are not figures.
        for path in ("docs/_static/logo.png", "tests/baseline.png"):
            self.assertNotIn(path, charts)

    def test_a_script_that_saves_a_figure_is_linked_to_it(self):
        self.assertEqual("high", self.link(
            "analysis/plot_bands.py", "paper/fig2_bands.pdf", "generates")["confidence"])

    def test_names_built_with_placeholders_match(self):
        for figure in ("paper/dos_300K.png", "paper/dos_600K.png"):
            self.assertIsNotNone(self.link("analysis/make_dos.py", figure, "generates"))

    def test_notebooks_are_read_for_their_code(self):
        self.assertIsNotNone(self.link(
            "notebooks/phonons.ipynb", "results/phonons.png", "generates"))
        # The notebook that makes a figure is its notebook file.
        chart = by_label(self.groups, "charts")["results/phonons.png"]
        self.assertEqual("notebooks/phonons.ipynb", chart["proposal"]["notebookFile"])

    def test_figure_numbers_come_from_file_names(self):
        chart = by_label(self.groups, "charts")["paper/fig2_bands.pdf"]
        self.assertEqual("2", chart["proposal"]["number"])

    def test_what_nothing_writes_is_listed_but_not_selected(self):
        charts = by_label(self.groups, "charts")
        self.assertTrue(charts["paper/fig2_bands.pdf"]["selected"])
        self.assertFalse(charts["docs/images/screenshot-ui.png"]["selected"])
        scripts = by_label(self.groups, "scripts")
        self.assertTrue(scripts["analysis/plot_bands.py"]["selected"])
        self.assertFalse(scripts["analysis/helpers.py"]["selected"])
        # Library modules and setup are not scripts.
        self.assertNotIn("setup.py", scripts)
        self.assertNotIn("mycode/__init__.py", scripts)

    def test_data_a_figure_script_reads_feeds_it(self):
        datasets = by_label(self.groups, "datasets")
        self.assertTrue(datasets["data/si_bands.dat"]["selected"])
        self.assertIsNotNone(self.link(
            "data/si_bands.dat", "analysis/plot_bands.py", "consumes"))
        # Read only by a script that makes no figure: listed, not selected.
        self.assertFalse(datasets["data/lattice.csv"]["selected"])

    def test_tools_are_what_the_figure_scripts_import(self):
        tools = by_label(self.groups, "tools")
        self.assertIn("mycode v1.2.0", tools)
        self.assertIn("numpy 1.26.4", tools)
        # A range is kept as stated; mpl_toolkits is matplotlib, listed once.
        self.assertIn("matplotlib >=3.8", tools)
        self.assertEqual(1, sum(1 for label in tools if label.startswith("matplotlib")))
        # No version declared: listed, version left to fill in.
        self.assertEqual("", tools["seaborn"]["proposal"]["version"])
        self.assertIn("version", tools["seaborn"]["needs_input"])
        # The repository's own package is not a dependency of itself.
        self.assertNotIn("solver", tools)
        self.assertTrue(tools["matplotlib >=3.8"]["selected"])
        self.assertFalse(tools["scipy"]["selected"])

    def test_tools_link_to_the_scripts_that_use_them(self):
        self.assertIsNotNone(self.link(
            "numpy 1.26.4", "analysis/plot_bands.py", "uses_tool"))
        self.assertIsNotNone(self.link(
            "matplotlib >=3.8", "analysis/make_dos.py", "uses_tool"))
        self.assertIsNotNone(self.link(
            "mycode v1.2.0", "analysis/plot_bands.py", "uses_tool"))

    def test_tests_and_tooling_are_left_out(self):
        paths = [p for kind in self.groups.values() for c in kind for p in c["paths"]]
        for left_out in ("tests/test_solver.py", ".github/workflows/ci.yml"):
            self.assertNotIn(left_out, paths)
        self.assertTrue(any("test file" in note for note in self.notes))

    def test_a_folder_that_moved_still_matches_by_name_with_lower_confidence(self):
        texts = dict(TEXTS, **{"analysis/plot_bands.py":
                               "plt.savefig('../output/fig2_bands.pdf')\n"})
        groups, suggestions, _n = ra.analyze_repo_tree(FILES, texts, REPO)
        ids = {c["label"]: c["id"] for kind in groups.values() for c in kind}
        link = [l for l in suggestions["links"]
                if l["from"] == ids["analysis/plot_bands.py"]
                and l["to"] == ids["paper/fig2_bands.pdf"]][0]
        self.assertEqual("medium", link["confidence"])

    def test_a_common_name_does_not_link_everything(self):
        files = FILES + ["run%d/out.png" % i for i in range(10)]
        texts = dict(TEXTS, **{"analysis/helpers.py": "plt.savefig('out.png')\n"})
        groups, suggestions, _n = ra.analyze_repo_tree(files, texts, REPO)
        helper = by_label(groups, "scripts")["analysis/helpers.py"]
        self.assertFalse([l for l in suggestions["links"] if l["from"] == helper["id"]
                          and l["type"] == "generates"])

    def test_a_truncated_notebook_still_gives_its_code(self):
        cut = NOTEBOOK[: NOTEBOOK.index("results/phonons.png") + 30]
        self.assertIn("savefig", ra.script_code("x.ipynb", cut))

    def test_no_release_leaves_the_version_to_the_curator(self):
        groups, _s, _n = ra.analyze_repo_tree(FILES, TEXTS, dict(REPO, version=""))
        tool = groups["tools"][0]
        self.assertEqual("", tool["proposal"]["version"])
        self.assertIn("version", tool["needs_input"])

    def test_reads_manifests_first_then_likely_plotting_scripts(self):
        plan = ra.plan_repo_reads(FILES)
        self.assertEqual("requirements.txt", plan[0])
        self.assertLess(plan.index("analysis/plot_bands.py"),
                        plan.index("analysis/helpers.py"))
        self.assertNotIn("tests/test_solver.py", plan)
        # requirements.txt and setup.py, then at most 2 scripts.
        self.assertEqual(4, len(ra.plan_repo_reads(FILES, limit=2)))


def fake_github(path):
    return {"host": "github", "path": path, "name": "mycode",
            "url": "https://github.com/" + path, "branch": "main",
            "commit": SHA, "version": "v1.2.0", "files": FILES,
            "truncated": False,
            "files_base": "https://github.com/%s/blob/%s" % (path, SHA),
            "raw_base": "https://raw.githubusercontent.com/%s/%s" % (path, SHA)}


class TestAnalyzeRepoUrl(CurationTestBase):
    def test_pins_every_read_and_link_to_one_commit(self):
        read = []

        def read_text(url):
            read.append(url)
            return TEXTS.get(url.split(SHA + "/", 1)[1], "")

        out = ra.analyze_repo_url("https://github.com/org/mycode",
                                  fetchers={"github.com": fake_github},
                                  read_text=read_text)
        self.assertEqual("https://github.com/org/mycode/blob/" + SHA,
                         out["root"])
        self.assertEqual(SHA, out["repo"]["commit"])
        self.assertTrue(read)
        for url in read:
            self.assertTrue(url.startswith(
                "https://raw.githubusercontent.com/org/mycode/%s/" % SHA), url)
        # The same candidate format as the folder analysis.
        self.assertTrue(out["candidates"]["charts"])
        self.assertEqual({"charts", "datasets", "scripts", "tools"},
                         set(out["candidates"]))
        self.assertIn("links", out["suggestions"])

    def test_an_unreadable_file_costs_only_its_own_evidence(self):
        def read_text(url):
            raise RuntimeError("boom")

        out = ra.analyze_repo_url("github.com/org/mycode",
                                  fetchers={"github.com": fake_github},
                                  read_text=read_text)
        # Nothing was readable: the images are still listed.
        self.assertTrue(out["candidates"]["charts"])


class TestAnalyzeRepoEndpoint(CurationTestBase):
    def post(self, url="https://github.com/org/mycode", csrf=True):
        headers = ({"X-CSRF-Token": self.csrf}
                   if csrf and getattr(self, "csrf", None) else {})
        with mock.patch.dict(ra.FETCHERS, {"github.com": fake_github}), \
                mock.patch("project.repoanalysis._read_text",
                           side_effect=lambda url: ""):
            return self.client.post("/api/curation/analyze-repo",
                                    json={"url": url}, headers=headers)

    def test_requires_sign_in(self):
        self.assertEqual(401, self.post(csrf=False).status_code)

    def test_requires_csrf(self):
        self.login()
        self.assertEqual(403, self.post(csrf=False).status_code)

    def test_analyzes_a_repository(self):
        self.login()
        response = self.post()
        self.assertEqual(200, response.status_code)
        self.assertEqual(SHA, response.json()["repo"]["commit"])

    def test_other_hosts_are_a_400_without_any_request(self):
        self.login()
        with mock.patch("project.repoanalysis.requests.get") as get:
            response = self.post(url="https://example.org/org/repo")
        self.assertEqual(400, response.status_code)
        get.assert_not_called()


# ---- a paper's (or any non-code record's) files kept in a repository -------

PAPER_FILES = [
    "README.md",
    ".gitignore",
    ".github/workflows/ci.yml",
    "datasets/bandgap/values.csv",
    "datasets/single.csv",
    "charts/figure_01/preview.png",
    "charts/figure_01/notebook.ipynb",
    "charts/figure_01/data/points.csv",
    "scripts/analysis/analyze.py",
    "scripts/plot.py",
]
PAPER_TEXTS = {"scripts/plot.py": '"""Plot the band gaps."""\nimport numpy\n'}


def fake_host(files, calls=None):
    """A GitHub fetcher over `files`, recording the ref it was asked for."""
    def fetch(path, ref=""):
        if calls is not None:
            calls.append((path, ref))
        return dict(fake_github(path), name=path.split("/")[-1],
                    files=list(files), branch=ref or "main", ref=ref)
    return fetch


class TestParseRepoLocation(CurationTestBase):
    def test_a_link_can_name_a_ref_and_a_folder(self):
        self.assertEqual(("github.com", "org/data", "v1.0", "paper/2024"),
                         ra.parse_repo_location(
                             "https://github.com/org/data/tree/v1.0/paper/2024"))
        self.assertEqual(("github.com", "org/data", SHA, ""),
                         ra.parse_repo_location(
                             "https://github.com/org/data/blob/" + SHA))
        self.assertEqual(("github.com", "org/data", SHA, ""),
                         ra.parse_repo_location(
                             "https://github.com/org/data/commit/" + SHA))
        self.assertEqual(("gitlab.com", "g/sub/p", "main", "my data"),
                         ra.parse_repo_location(
                             "https://gitlab.com/g/sub/p/-/tree/main/my%20data"))
        self.assertEqual(("github.com", "org/data", "", ""),
                         ra.parse_repo_location("github.com/org/data"))

    def test_refs_and_folders_are_validated(self):
        for ok in ("main", "v1.2.0", "feature/new-plots", SHA, "release_2"):
            self.assertEqual(ok, ra.clean_ref(ok))
        self.assertEqual("", ra.clean_ref("  "))
        for bad in ("../x", "a..b", "-x", "a b", "x?y", "a//b", "x/", "x.lock",
                    "x#y", "%2e%2e", "a" * 300):
            with self.assertRaises(ra.RepoError, msg=bad):
                ra.clean_ref(bad)
        for bad in ("https://github.com/org/r/tree/main/../../x",
                    "https://github.com/org/r/tree/main/%2e%2e/x",
                    "https://github.com/org/r/tree/a..b"):
            with self.assertRaises(ra.RepoError, msg=bad):
                ra.parse_repo_location(bad)


class TestPinnedToARef(CurationTestBase):
    def test_the_named_ref_is_what_is_read(self):
        calls = []
        out = ra.analyze_repo_url("https://github.com/org/mycode", ref="v1.2.0",
                                  fetchers={"github.com": fake_host(FILES, calls)},
                                  read_text=lambda url: "")
        self.assertEqual([("org/mycode", "v1.2.0")], calls)
        self.assertEqual("v1.2.0", out["repo"]["ref"])

    def test_a_pinned_root_is_read_at_its_own_commit(self):
        calls = []
        ra.analyze_repo_url("https://github.com/org/data/blob/" + SHA,
                            work_type="paper",
                            fetchers={"github.com": fake_host(PAPER_FILES, calls)},
                            read_text=lambda url: "")
        self.assertEqual([("org/data", SHA)], calls)

    def test_an_explicit_ref_wins_over_the_link(self):
        calls = []
        ra.analyze_repo_url("https://github.com/org/data/tree/main",
                            ref="v2", pin_only=True,
                            fetchers={"github.com": fake_host(PAPER_FILES, calls)})
        self.assertEqual([("org/data", "v2")], calls)

    def test_no_ref_keeps_the_old_one_argument_fetcher_call(self):
        # fake_github takes only the path, as the existing fetchers did.
        out = ra.analyze_repo_url("https://github.com/org/mycode", pin_only=True,
                                  fetchers={"github.com": fake_github})
        self.assertEqual(SHA, out["repo"]["commit"])

    def test_github_is_asked_for_the_ref_and_a_missing_one_is_explained(self):
        seen = []

        class Response:
            def __init__(self, data=None, text=""):
                self._data, self.text = data, text

            def json(self):
                return self._data

        def get(url, headers=None, params=None):
            seen.append(url)
            if url.endswith("/commits/no/such"):
                raise ra.RepoError("not found", 422)
            if "/commits/" in url:
                return Response(text=SHA)
            if "/git/trees/" in url:
                return Response({"tree": [{"type": "blob", "path": "a.py"}]})
            if url.endswith(("/releases/latest", "/tags")):
                raise ra.RepoError("none", 404)
            return Response({"default_branch": "main", "name": "data"})

        with mock.patch.object(ra, "_get", side_effect=get):
            repo = ra.fetch_github("org/data", "feature/x")
            self.assertIn("https://api.github.com/repos/org/data/commits/feature/x",
                          seen)
            self.assertEqual(SHA, repo["commit"])
            self.assertEqual("feature/x", repo["branch"])
            with self.assertRaises(ra.RepoError) as caught:
                ra.fetch_github("org/data", "no/such")
        self.assertEqual(404, caught.exception.status)
        self.assertIn('"no/such"', str(caught.exception))


class TestPinOnly(CurationTestBase):
    def test_pins_without_reading_any_file(self):
        def read_text(url):
            raise AssertionError("pin_only must not read files")

        out = ra.analyze_repo_url("https://github.com/org/data", pin_only=True,
                                  work_type="paper",
                                  fetchers={"github.com": fake_host(PAPER_FILES)},
                                  read_text=read_text)
        self.assertEqual("https://github.com/org/data/blob/" + SHA, out["root"])
        self.assertEqual(SHA, out["repo"]["commit"])
        self.assertNotIn("candidates", out)


class TestARecordsFilesInARepository(CurationTestBase):
    def analyze(self, url="https://github.com/org/data", files=PAPER_FILES,
                **kwargs):
        read = []

        def read_text(url):
            read.append(url)
            return PAPER_TEXTS.get(url.split(SHA + "/", 1)[1], "")

        out = ra.analyze_repo_url(url, fetchers={"github.com": fake_host(files)},
                                  read_text=read_text, **kwargs)
        return out, read

    def test_a_folder_standard_repository_is_read_like_a_project_folder(self):
        out, read = self.analyze(work_type="paper")
        self.assertEqual("folder", out["layout"])
        self.assertEqual("standard", out["structure_mode"])
        self.assertEqual("https://github.com/org/data/blob/" + SHA, out["root"])
        self.assertEqual(SHA, out["repo"]["commit"])
        charts = out["candidates"]["charts"]
        self.assertEqual(["charts/figure_01/preview.png"],
                         [c["proposal"]["imageFile"] for c in charts])
        self.assertIn(["datasets/bandgap"],
                      [c["proposal"]["files"] for c in out["candidates"]["datasets"]])
        self.assertIn(["scripts/plot.py"],
                      [c["proposal"]["files"] for c in out["candidates"]["scripts"]])
        # .github/ and dot-files are tooling, not a structure problem.
        self.assertEqual([], [i for i in out["structure_issues"]
                              if i["path"].startswith(".")])
        # Every evidence read is at the pinned commit.
        for url in read:
            self.assertTrue(url.startswith(
                "https://raw.githubusercontent.com/org/data/%s/" % SHA), url)
        # The folder analysis's own response keys are all there.
        for key in ("boundary_trees", "chart_image_groups", "suggestions",
                    "normalized_roles"):
            self.assertIn(key, out)

    def test_every_non_code_type_gets_the_folder_reading(self):
        for work_type in ("paper", "report", "dataset", "other"):
            out, _read = self.analyze(work_type=work_type)
            self.assertEqual("folder", out["layout"], work_type)

    def test_the_folder_analysis_options_are_honoured_and_validated(self):
        out, _read = self.analyze(work_type="paper",
                                  boundaries={"datasets": ["datasets/single.csv"]})
        self.assertEqual([["datasets/single.csv"]],
                         [c["proposal"]["files"] for c in out["candidates"]["datasets"]])
        with self.assertRaises(ra.RepoError) as caught:
            self.analyze(work_type="paper",
                         boundaries={"datasets": ["../outside"]})
        self.assertEqual(400, caught.exception.status)

    def test_a_folder_inside_the_repository_is_the_root(self):
        nested = ["paper2024/" + p for p in PAPER_FILES if not p.startswith(".")]
        out, read = self.analyze(
            url="https://github.com/org/data/tree/main/paper2024",
            files=nested + ["other/charts/x/y.png"], work_type="paper")
        self.assertEqual("https://github.com/org/data/blob/%s/paper2024" % SHA,
                         out["root"])
        self.assertEqual("paper2024", out["repo"]["folder"])
        self.assertEqual(["charts/figure_01/preview.png"],
                         [c["proposal"]["imageFile"] for c in out["candidates"]["charts"]])
        for url in read:
            self.assertTrue(url.startswith(
                "https://raw.githubusercontent.com/org/data/%s/paper2024/" % SHA), url)

    def test_an_empty_folder_is_explained(self):
        with self.assertRaises(ra.RepoError) as caught:
            self.analyze(url="https://github.com/org/data/tree/main/nothing",
                         work_type="paper")
        self.assertEqual(404, caught.exception.status)
        self.assertIn("nothing", str(caught.exception))

    def test_any_other_layout_is_read_figure_first_without_a_repository_tool(self):
        out, _read = self.analyze(files=FILES, work_type="paper")
        self.assertEqual("figures", out["layout"])
        self.assertTrue(out["candidates"]["charts"])
        names = [t["proposal"]["packageName"] for t in out["candidates"]["tools"]]
        self.assertNotIn("data", names)
        self.assertTrue(any("not laid out like a Qresp project folder" in n
                            for n in out["warnings"]))

    def test_a_code_record_is_still_read_figure_first(self):
        for work_type in (None, "", "software"):
            out, _read = self.analyze(files=PAPER_FILES, work_type=work_type)
            self.assertEqual("figures", out["layout"])
            self.assertEqual("data", out["candidates"]["tools"][0]["proposal"]["packageName"])


class TestAnalyzeRepoEndpointOptions(CurationTestBase):
    def post(self, body):
        with mock.patch.dict(ra.FETCHERS,
                             {"github.com": fake_host(PAPER_FILES)}), \
                mock.patch("project.repoanalysis._read_text",
                           side_effect=lambda url: ""):
            return self.client.post("/api/curation/analyze-repo", json=body,
                                    headers={"X-CSRF-Token": self.csrf})

    def test_passes_ref_work_type_and_pin_only_through(self):
        self.login()
        response = self.post({"url": "https://github.com/org/data",
                              "ref": "v1.0", "work_type": "paper",
                              "pin_only": True})
        self.assertEqual(200, response.status_code, response.text)
        self.assertEqual("v1.0", response.json()["repo"]["ref"])
        self.assertNotIn("candidates", response.json())
        response = self.post({"url": "https://github.com/org/data",
                              "work_type": "paper"})
        self.assertEqual("folder", response.json()["layout"])

    def test_a_bad_ref_is_a_400_without_any_request(self):
        self.login()
        with mock.patch("project.repoanalysis.requests.get") as get:
            response = self.client.post(
                "/api/curation/analyze-repo",
                json={"url": "https://github.com/org/data", "ref": "../../x"},
                headers={"X-CSRF-Token": self.csrf})
        self.assertEqual(400, response.status_code)
        get.assert_not_called()
