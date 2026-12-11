"""Script and figure search (project/artifact_search.py).

Built from plain record dicts, the shape `Paper.to_mongo().to_dict()` gives,
so the ranking is tested without MongoDB; the Claude step is tested with the
provider call mocked.
"""

import json
import unittest
from unittest import mock

from bson import ObjectId

from project import artifact_search as search


def ccd_paper(**overrides):
    paper = {
        "_id": ObjectId("64b000000000000000000001"),
        "reference": {
            "title": "First-principles calculation of photoluminescence of the NV center",
            "DOI": "10.1000/nv",
            "year": 2021,
            "authors": [{"firstName": "Yu", "lastName": "Jin"}],
            "publishedAbstract": "We compute the phonon sideband of defects.",
        },
        "tags": ["defects", "photoluminescence"],
        "info": {"fileServerPath": "https://notebook.rcc.uchicago.edu/files/nv"},
        "charts": [
            {"id": "c0", "number": "3", "imageFile": "figures/ccd.png",
             "caption": "1D configuration coordinate diagram of the NV center with the "
                        "effective phonon frequency fitted from parabolas.",
             "properties": ["configuration coordinate diagram", "phonon"]},
            {"id": "c1", "number": "4", "imageFile": "figures/pl_spectrum.png",
             "caption": "Photoluminescence line shape compared with experiment.",
             "properties": ["photoluminescence"]},
        ],
        "scripts": [
            {"id": "s0", "files": ["scripts/plot_ccd.py"],
             "readme": "Fits parabolas to the ground and excited state energies and "
                       "plots the 1D CCD.", "keywords": ["CCD"]},
            {"id": "s1", "files": ["scripts/run_pw.sh"],
             "readme": "Runs the relaxations.", "keywords": []},
        ],
        "datasets": [
            {"id": "d0", "files": ["data/ccd_energies.dat"],
             "readme": "Total energies along the configuration coordinate.",
             "keywords": []},
        ],
        "tools": [
            {"id": "t0", "kind": "software", "packageName": "Quantum ESPRESSO",
             "version": "6.8"},
        ],
        "heads": [],
        "workflow": {"nodes": ["c0", "s0", "d0", "t0"],
                     "edges": [{"from": "d0", "to": "s0", "type": "consumes"},
                               {"from": "s0", "to": "c0", "type": "generates"},
                               ["t0", "d0"]]},
        "work_type": "paper",
    }
    paper.update(overrides)
    return paper


def band_paper():
    return {
        "_id": ObjectId("65b000000000000000000002"),
        "reference": {"title": "GW band structure of silicon", "year": 2019},
        "tags": ["GW"],
        "info": {"fileServerPath": ""},
        "charts": [{"id": "c0", "number": "1", "imageFile": "bands.png",
                    "caption": "Quasiparticle band structure of bulk silicon."}],
        "scripts": [{"id": "s0", "files": ["bands/plotBands.ipynb"],
                     "readme": "Plots the GW band structure."}],
        "datasets": [],
        "tools": [{"id": "t0", "packageName": "WEST", "version": "5.0"}],
        "heads": [],
        "workflow": {"nodes": [], "edges": [["s0", "c0"]]},
    }


def index_of(*papers):
    return search.Index(search.build_documents(list(papers)))


class TestText(unittest.TestCase):
    def test_stemming_and_splitting(self):
        self.assertEqual(search.stem("phonons"), "phonon")
        self.assertEqual(search.stem("fitting"), "fit")
        self.assertEqual(search.tokens("plotBands_final"), ["plot", "band", "final"])

    def test_file_names_say_what_they_are(self):
        name, folder = search.file_tokens("scripts/plot_ccd.py")
        self.assertIn("ccd", name)
        self.assertIn("python", name)
        self.assertIn("script", folder)


class TestDocuments(unittest.TestCase):
    def test_one_document_per_artifact_with_its_record_and_links(self):
        docs = {d["key"]: d for d in search.build_documents([ccd_paper()])}
        self.assertEqual(len(docs), 6)
        fig = docs["64b000000000000000000001:c0"]
        self.assertEqual(fig["type"], "figure")
        self.assertEqual(fig["label"], "Figure 3")
        self.assertEqual(fig["image"], "figures/ccd.png")
        self.assertEqual(fig["record"]["doi"], "10.1000/nv")
        self.assertEqual(fig["codes"], ["Quantum ESPRESSO"])
        self.assertEqual([l["id"] for l in fig["linked"]], ["s0"])
        script = docs["64b000000000000000000001:s0"]
        self.assertEqual(sorted(l["id"] for l in script["linked"]), ["c0", "d0"])
        tool = docs["64b000000000000000000001:t0"]
        self.assertEqual(tool["label"], "Quantum ESPRESSO 6.8")

    def test_ranking_internals_never_leave_the_server(self):
        doc = search.build_documents([ccd_paper()])[0]
        public = search._public(doc, 1.0, [])
        self.assertFalse([k for k in public if k.startswith("_")])
        json.dumps(public)  # serialisable


class TestRanking(unittest.TestCase):
    def setUp(self):
        self.index = index_of(ccd_paper(), band_paper())

    def keys(self, q, **kw):
        rows, _counts, _hint = search.run_search(self.index, q, **kw)
        return [d["key"].split(":")[1] + "@" + d["record"]["id"][-1] for d, _s, _m in rows]

    def test_the_roadmap_example_finds_the_ccd_script_first(self):
        keys = self.keys("give me a script that generates a 1D CCD and "
                         "calculates effective phonon frequency")
        self.assertEqual(keys[0], "s0@1")
        self.assertIn("c0@1", keys[:3])

    def test_a_figure_question_prefers_figures(self):
        self.assertEqual(self.keys("plot of the band structure")[0], "c0@2")

    def test_matches_say_where(self):
        rows, _c, _h = search.run_search(self.index, "configuration coordinate diagram")
        fig = [m for d, _s, m in rows if d["key"].endswith("01:c0")][0]
        self.assertIn("caption", fig)
        self.assertIn("keywords", fig)

    def test_type_and_code_filters(self):
        self.assertEqual(self.keys("band", kind="script"), ["s0@2"])
        self.assertTrue(all(k.endswith("@2") for k in self.keys("structure", code="west")))
        self.assertEqual(self.keys("structure", code="Nonexistent"), [])

    def test_counts_are_before_the_type_filter(self):
        _rows, counts, _h = search.run_search(self.index, "ccd", kind="figure")
        self.assertGreaterEqual(counts["script"], 1)
        self.assertGreaterEqual(counts["figure"], 1)

    def test_an_empty_query_lists_newest_records_first(self):
        keys = self.keys("")
        self.assertEqual(len(keys), 9)
        self.assertTrue(keys[0].endswith("@2"))  # later ObjectId => newer

    def test_nothing_found(self):
        self.assertEqual(self.keys("zzzz qqqq"), [])

    def test_codes_facet(self):
        names = [c["name"] for c in self.index.codes]
        self.assertEqual(sorted(names), ["Quantum ESPRESSO", "WEST"])


class TestEndpoint(unittest.TestCase):
    def test_search_uses_only_public_records(self):
        # The loader IS active_papers(): private/inactive never reach it.
        with mock.patch.object(search, "_load_papers", return_value=[ccd_paper()]) as load, \
                mock.patch.object(search, "_signature", return_value=None), \
                mock.patch.object(search, "smart_available", return_value=False):
            search.invalidate()
            body, status = search.search(q="ccd", limit=2)
        load.assert_called_once()
        self.assertEqual(status, 200)
        self.assertEqual(len(body["results"]), 2)
        self.assertEqual(body["indexed"]["records"], 1)
        self.assertFalse(body["smart_available"])
        self.assertIn("matched", body["results"][0])

    def test_the_index_is_reused_until_the_records_change(self):
        signature = mock.patch.object(search, "_signature", side_effect=[
            (1, 1, "a"), (1, 1, "a"), (2, 1, "b"), (2, 1, "b")])
        with mock.patch.object(search, "_load_papers", return_value=[ccd_paper()]) as load, \
                signature:
            search.invalidate()
            search.get_index(now=1000.0)
            search.get_index(now=1001.0)
            self.assertEqual(load.call_count, 1)
            search.get_index(now=1002.0)      # a record changed
            self.assertEqual(load.call_count, 2)
            search.get_index(now=1002.0 + search.INDEX_TTL + 1)  # too old
            self.assertEqual(load.call_count, 3)


# The handler under its CSRF wrapper: the wrapper reads the Flask session,
# which only exists inside a request; the CSRF check itself is tested with
# the real app elsewhere (test_auth / test_curation_ai).
def rank(body):
    return search.rank.__wrapped__(body)


class TestRankIsCsrfProtected(unittest.TestCase):
    def test_the_route_is_wrapped(self):
        self.assertTrue(hasattr(search.rank, "__wrapped__"))


class FakeAnswer(str):
    model = "us.anthropic.claude-opus-4-6-v1"


class TestSmartRanking(unittest.TestCase):
    def setUp(self):
        self.index = index_of(ccd_paper(), band_paper())
        self.patches = [
            mock.patch.object(search, "get_index", return_value=self.index),
            mock.patch("project.curation_ai._start", return_value=({"MODEL": "m"}, "a@b.c", None)),
            mock.patch("project.curation_ai._refund"),
        ]
        for p in self.patches:
            p.start()
        self.refund = __import__("project.curation_ai", fromlist=["_refund"])._refund

    def tearDown(self):
        for p in self.patches:
            p.stop()

    def answers(self, *texts):
        return mock.patch.object(search.assist, "call_gemini",
                                 side_effect=[(FakeAnswer(t), None) for t in texts])

    def test_claude_expands_then_reranks_with_reasons(self):
        expand = json.dumps({"terms": ["configuration coordinate diagram", "phonon"],
                             "type": "script"})
        # Which ref the CCD script gets among the candidates.
        rows, _c, _h = search.run_search(self.index, "1D CCD effective phonon frequency",
                                         extra_terms=["configuration coordinate diagram", "phonon"])
        ref_of = {d["key"]: "r%d" % i for i, (d, _s, _m) in enumerate(rows, 1)}
        script_ref = ref_of["64b000000000000000000001:s0"]
        rerank = json.dumps({"results": [
            {"ref": script_ref, "relevance": 3, "why": "Fits parabolas and plots the 1D CCD."},
            {"ref": "r999", "relevance": 3, "why": "invented"},
        ]})
        with self.answers(expand, rerank) as call:
            body, status = rank({"consent": True, "q": "1D CCD effective phonon frequency"})
        self.assertEqual(status, 200)
        self.assertEqual(call.call_count, 2)
        self.assertEqual(len(body["results"]), 1)
        top = body["results"][0]
        self.assertEqual(top["key"], "64b000000000000000000001:s0")
        self.assertEqual(top["relevance"], 3)
        self.assertIn("parabolas", top["why"])
        self.assertIn("configuration coordinate diagram", body["terms"])
        self.assertTrue(body["others"])
        self.assertNotIn(top["key"], [o["key"] for o in body["others"]])
        # What Claude saw: only the server's own candidates, no paths or ids.
        sent = call.call_args_list[1][0][1]
        self.assertEqual(sent["query"], "1D CCD effective phonon frequency")
        self.assertTrue(all("record_title" in c and "key" not in c for c in sent["candidates"]))

    def test_a_failed_ranking_still_returns_the_keyword_results(self):
        err = search.assist.ProviderError("busy", search.assist.ERROR_RATE_LIMITED) \
            if hasattr(search.assist, "ProviderError") else Exception("busy")
        with mock.patch.object(search.assist, "call_gemini",
                               side_effect=[(None, err), (None, err)]), \
                mock.patch("project.curation_ai._provider_failure",
                           return_value=({"error": "busy"}, 429)):
            body, status = rank({"consent": True, "q": "band structure"})
        self.assertEqual(status, 200)
        self.assertEqual(body["results"], [])
        self.assertTrue(body["others"])
        self.assertEqual(body["ranking_status"], 429)

    def test_a_short_query_is_refused_before_any_ai_call(self):
        with mock.patch.object(search.assist, "call_gemini") as call:
            body, status = rank({"consent": True, "q": "a"})
        self.assertEqual(status, 400)
        call.assert_not_called()

    def test_the_ai_gate_is_respected(self):
        with mock.patch("project.curation_ai._start",
                        return_value=(None, None, ({"error": "authentication required"}, 401))), \
                mock.patch.object(search.assist, "call_gemini") as call:
            body, status = rank({"q": "band structure"})
        self.assertEqual(status, 401)
        call.assert_not_called()


if __name__ == "__main__":
    unittest.main()
