import os
import unittest
from unittest import mock

# Qresp reads a file server's folder listings in two places: the curator's
# file browser (util.Dtree, POST /api/dircont) and folder analysis
# (curation._list_directory). RCC (Midway) lists folders as an Apache table;
# NERSC's Science Gateway lists them as a <ul>. Both must work, and NERSC's
# public m542 folder must be an allowed root. No external request is made.
from project import curation
from project.util import Dtree

NERSC = "https://portal.nersc.gov/cfs/m542/qresp"
RCC = "https://notebook.rcc.uchicago.edu/files"

# Verbatim from https://portal.nersc.gov/cfs/m542/qresp/test-record/ (2026-12-03),
# plus a sub-folder entry.
NERSC_LISTING = b"""<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://www.w3.org/TR/html4/strict.dtd">
<html>
 <head>
  <title>Index of /cfs/m542/qresp/test-record</title>
 </head>
 <body>
<h1>Index of /cfs/m542/qresp/test-record</h1>
<ul><li><a href="/cfs/m542/qresp/"> Parent Directory</a></li>
<li><a href="README.txt"> README.txt</a></li>
<li><a href="figures/"> figures/</a></li>
</ul>
</body></html>
"""

# Apache "fancy" index as RCC serves it: header sort links, then rows.
RCC_LISTING = b"""<html><body><h1>Index of /files/paper</h1>
<table>
<tr><th><a href="?C=N;O=D">Name</a></th><th><a href="?C=M;O=A">Last modified</a></th></tr>
<tr><td valign="top"></td><td><a href="/files/">Parent Directory</a></td><td>-</td></tr>
<tr><td valign="top"></td><td><a href="figures/">figures/</a></td><td>-</td></tr>
<tr><td valign="top"></td><td><a href="README.md">README.md</a></td><td>1K</td></tr>
</table></body></html>
"""


def _response(content):
    response = mock.Mock()
    response.content = content
    response.raise_for_status = mock.Mock()
    return response


class TestFileBrowserListing(unittest.TestCase):
    """The curator's file browser (Dtree.fetchForTreeFromHttp)."""

    def _tree(self, url, content):
        with mock.patch("project.util.requests.get",
                        return_value=_response(content)):
            return Dtree(url).fetchForTreeFromHttp()

    def test_nersc_list_listing_gives_files_and_folders(self):
        nodes = self._tree(NERSC + "/test-record", NERSC_LISTING)
        self.assertEqual(["README.txt", "figures/"], [n["title"] for n in nodes])
        self.assertEqual(NERSC + "/test-record/README.txt", nodes[0]["key"])
        self.assertNotIn("folder", nodes[0])
        self.assertEqual("true", nodes[1].get("folder"))

    def test_rcc_table_listing_is_unchanged(self):
        nodes = self._tree(RCC + "/paper", RCC_LISTING)
        self.assertEqual(["figures/", "README.md"], [n["title"] for n in nodes])
        self.assertEqual("true", nodes[0].get("folder"))


class TestFolderAnalysisListing(unittest.TestCase):
    """Folder analysis (curation._list_directory) reads NERSC listings."""

    def test_nersc_list_listing(self):
        with mock.patch("project.curation.requests.get",
                        return_value=_response(NERSC_LISTING)):
            dirs, files = curation._list_directory(NERSC + "/test-record")
        self.assertEqual(["figures"], dirs)
        self.assertEqual(["README.txt"], files)


class TestNerscIsAnAllowedRoot(unittest.TestCase):

    def setUp(self):
        self._saved = os.environ.pop("QRESP_FILESERVER_ROOTS", None)

    def tearDown(self):
        if self._saved is not None:
            os.environ["QRESP_FILESERVER_ROOTS"] = self._saved

    def test_default_roots_include_rcc_first_then_nersc(self):
        self.assertEqual([RCC, NERSC], curation._allowed_roots())

    def test_nersc_folder_resolves(self):
        self.assertEqual(NERSC + "/test-record",
                         curation.resolve_folder_url(NERSC + "/test-record/"))

    def test_other_nersc_projects_are_refused(self):
        with self.assertRaises(curation.FolderError):
            curation.resolve_folder_url(
                "https://portal.nersc.gov/cfs/m4420/folder1")

    def test_relative_paths_still_resolve_against_rcc(self):
        self.assertEqual(RCC + "/paper", curation.resolve_folder_url("paper"))

    def test_nersc_tls_is_verified(self):
        self.assertTrue(curation._verify_for(NERSC + "/test-record"))


if __name__ == "__main__":
    unittest.main()
