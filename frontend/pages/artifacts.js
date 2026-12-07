import { Fragment, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import NextLink from "next/link";
import axios from "axios";

import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  LinearProgress,
  Link,
  Paper,
  Skeleton,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { AutoAwesome, Clear, Search as SearchIcon } from "@mui/icons-material";

import SEO from "../components/seo";
import ExploreTabs from "../components/Explore/ExploreTabs";
import ArtifactCard from "../components/ArtifactSearch/ArtifactCard";
import AuthContext from "../Context/Auth/authContext";
import { AI_PRIVACY, AI_WHERE, modelLabel } from "../Utils/aiProvider";
import {
  ARTIFACT_KINDS,
  EXAMPLE_QUERIES,
  PAGE_SIZE,
  errorMessage,
  highlightTerms,
  keywordParams,
  queryFromSearch,
  rankBody,
  readAiConsent,
  saveAiConsent,
  searchFromQuery,
} from "../Utils/artifactSearch";

const MAROON = "#800000";

const pill = {
  flexWrap: "wrap",
  gap: 0.75,
  "& .MuiToggleButtonGroup-grouped": {
    border: "1px solid #ccc !important",
    borderRadius: "16px !important",
    px: 1.5,
    py: 0.25,
    textTransform: "none",
  },
  "& .Mui-selected": {
    backgroundColor: `${MAROON} !important`,
    color: "#fff !important",
    borderColor: `${MAROON} !important`,
  },
};

const ResultSkeleton = () => (
  <Paper variant="outlined" sx={{ p: 2, display: "flex", gap: 2, borderRadius: 2 }}>
    <Skeleton variant="rounded" width={112} height={84} />
    <Box sx={{ flex: 1 }}>
      <Skeleton width="40%" />
      <Skeleton />
      <Skeleton width="80%" />
    </Box>
  </Paper>
);

const ArtifactsPage = () => {
  const router = useRouter();
  const { authenticated } = useContext(AuthContext) || {};
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  // The search on screen is the URL's (q, kind, code, smart): shareable, and
  // Back returns to it.
  const current = useMemo(() => searchFromQuery(router.query || {}), [router.query]);
  const [draft, setDraft] = useState(current.q);
  useEffect(() => setDraft(current.q), [current.q]);

  const [keyword, setKeyword] = useState(null); // last GET response
  const [extra, setExtra] = useState([]); // "Show more" pages
  const [loading, setLoading] = useState(true);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error, setError] = useState("");
  const [smartResult, setSmartResult] = useState(null);
  const [ranking, setRanking] = useState(false);
  const [smartError, setSmartError] = useState("");
  const [consentOpen, setConsentOpen] = useState(false);
  // Read after mount: the server has no session storage.
  const [consented, setConsented] = useState(false);
  useEffect(() => setConsented(readAiConsent()), []);
  const run = useRef(0);

  const go = (change) => {
    const next = { ...current, ...change };
    router.push({ pathname: "/artifacts", query: queryFromSearch(next) }, undefined, {
      shallow: true,
      scroll: false,
    });
  };

  // On only when asked for (URL), signed in AND agreed to in this session --
  // a shared link with smart=1 never sends anything without the consent.
  const smartOn = current.smart && Boolean(authenticated) && consented;
  const canRank = smartOn && current.q.trim().length >= 3 && keyword && keyword.smart_available;

  // Keyword results first (instant), then -- when asked for -- Claude's ranking.
  useEffect(() => {
    if (!router.isReady) return;
    const id = ++run.current;
    setLoading(true);
    setError("");
    setExtra([]);
    setSmartResult(null);
    setSmartError("");
    axios
      .get("/api/artifacts/search", { params: keywordParams(current) })
      .then((res) => {
        if (id !== run.current) return;
        setKeyword(res.data || null);
      })
      .catch((err) => {
        if (id !== run.current) return;
        setKeyword(null);
        setError(errorMessage(err, false));
      })
      .finally(() => {
        if (id === run.current) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, current.q, current.kind, current.code]);

  useEffect(() => {
    if (!canRank) return;
    const id = run.current;
    setRanking(true);
    setSmartError("");
    axios
      .post("/api/assist/rank-artifacts", rankBody(current))
      .then((res) => {
        if (id !== run.current) return;
        const data = res.data || {};
        setSmartResult(data);
        if (data.ranking_error) setSmartError(`Claude could not rank these results: ${data.ranking_error}`);
      })
      .catch((err) => {
        if (id === run.current) setSmartError(errorMessage(err, true));
      })
      .finally(() => {
        if (id === run.current) setRanking(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRank, current.q, current.kind, current.code]);

  const submit = (event) => {
    if (event) event.preventDefault();
    go({ q: draft });
  };

  const toggleSmart = (on) => {
    if (on && !consented) {
      setConsentOpen(true);
      return;
    }
    go({ smart: on });
  };

  const showMore = () => {
    const offset = PAGE_SIZE + extra.length;
    setMoreLoading(true);
    axios
      .get("/api/artifacts/search", { params: keywordParams(current, offset) })
      .then((res) => setExtra((was) => was.concat((res.data && res.data.results) || [])))
      .catch((err) => setError(errorMessage(err, false)))
      .finally(() => setMoreLoading(false));
  };

  const smartShown =
    smartOn && Boolean(smartResult && smartResult.results && smartResult.results.length);
  const keywordResults = ((keyword && keyword.results) || []).concat(extra);
  const terms = highlightTerms(current.q, (smartResult && smartResult.terms) || []);
  const counts = (smartOn && smartResult && smartResult.counts) || (keyword && keyword.counts) || {};
  const total = keyword ? keyword.total : 0;
  const allCount = Object.values(counts).reduce((a, b) => a + (b || 0), 0);
  const codes = (keyword && keyword.codes) || [];
  const indexed = keyword && keyword.indexed;
  const hasQuery = Boolean(current.q.trim());
  const smartAvailable = Boolean(keyword && keyword.smart_available);
  const loginHref = `/login?next=${encodeURIComponent(router.asPath || "/artifacts")}`;

  return (
    <Fragment>
      <SEO
        title="Qresp | Find scripts, figures and data"
        description="Search inside curated research records for the scripts, figures, datasets and tools behind them."
        author="Qresp"
      />
      <Container maxWidth="lg">
        <Box sx={{ display: "flex", flexDirection: "column", mt: 4, mb: 8 }}>
          <Typography
            variant="overline"
            component="div"
            sx={{ color: MAROON, letterSpacing: "0.1em", fontWeight: 700, lineHeight: 1.8 }}
          >
            Explore
          </Typography>
          <ExploreTabs current="artifacts" />
          <Typography
            variant="h4"
            component="h1"
            sx={{ fontWeight: 700, color: "#222", fontSize: { xs: "1.6rem", md: "2.1rem" } }}
          >
            Find scripts, figures and data
          </Typography>
          <Typography variant="body1" sx={{ color: "#555", mt: 0.75, mb: 2.5, maxWidth: 760 }}>
            Describe what you are looking for in your own words. Qresp searches
            the captions, descriptions, file names and tools of every figure,
            script, dataset and tool in published records, and links straight
            to the files.
          </Typography>

          {/* THE QUESTION */}
          <Paper
            component="form"
            role="search"
            onSubmit={submit}
            elevation={0}
            sx={{
              p: { xs: 1.5, sm: 2 },
              borderRadius: 2,
              border: "1px solid",
              borderColor: "divider",
              bgcolor: "#FBFBFB",
            }}
          >
            <Box sx={{ display: "flex", gap: 1, alignItems: "stretch" }}>
              {/* MUI 9 reads slotProps; the old inputProps/InputProps are ignored. */}
              <TextField
                fullWidth
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="e.g. a script that fits a 1D configuration coordinate diagram"
                slotProps={{
                  htmlInput: { "aria-label": "What are you looking for?", maxLength: 300 },
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon sx={{ color: "#888" }} />
                      </InputAdornment>
                    ),
                    endAdornment: draft ? (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label="Clear the search"
                          size="small"
                          onClick={() => {
                            setDraft("");
                            go({ q: "" });
                          }}
                        >
                          <Clear fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ) : null,
                    sx: { bgcolor: "#fff", fontSize: "1.05rem" },
                  },
                }}
              />
              <Button
                type="submit"
                variant="contained"
                disableElevation
                sx={{
                  px: 3,
                  textTransform: "none",
                  fontWeight: 700,
                  bgcolor: MAROON,
                  "&:hover": { bgcolor: "#5f0000" },
                }}
              >
                Search
              </Button>
            </Box>

            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.75, mt: 1.25 }}>
              <Typography variant="caption" sx={{ color: "text.secondary", mr: 0.25 }}>
                Try:
              </Typography>
              {EXAMPLE_QUERIES.map((example) => (
                <Chip
                  key={example}
                  label={example}
                  size="small"
                  variant="outlined"
                  clickable
                  onClick={() => {
                    setDraft(example);
                    go({ q: example });
                  }}
                  sx={{ borderColor: "#ddd", color: "#444", "&:hover": { borderColor: MAROON } }}
                />
              ))}
            </Box>

            {/* CLAUDE: opt-in, signed in, said plainly what it does. */}
            {smartAvailable ? (
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 1,
                  mt: 1.5,
                  pt: 1.25,
                  borderTop: "1px solid #EEE",
                }}
                data-testid="smart-toggle"
              >
                <AutoAwesome sx={{ color: MAROON, fontSize: 20 }} aria-hidden />
                {authenticated ? (
                  <Switch
                    checked={smartOn}
                    onChange={(event) => toggleSmart(event.target.checked)}
                    slotProps={{ input: { "aria-label": "Rank results with Claude" } }}
                    sx={{
                      "& .MuiSwitch-switchBase.Mui-checked": { color: MAROON },
                      "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": { bgcolor: MAROON },
                    }}
                  />
                ) : null}
                <Typography variant="body2" sx={{ fontWeight: 600, color: "#333" }}>
                  Rank with Claude
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", flex: 1, minWidth: 220 }}>
                  {authenticated ? (
                    "Finds matches by meaning, not just words, and says why each result fits."
                  ) : (
                    <Fragment>
                      Finds matches by meaning and explains each one.{" "}
                      <Link component={NextLink} href={loginHref} sx={{ color: MAROON, fontWeight: 600 }}>
                        Sign in
                      </Link>{" "}
                      to use it.
                    </Fragment>
                  )}
                </Typography>
              </Box>
            ) : null}
          </Paper>

          {/* FILTERS */}
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
              mt: 2.5,
              mb: 1.5,
            }}
          >
            <ToggleButtonGroup
              exclusive
              size="small"
              value={current.kind}
              onChange={(_e, next) => next !== null && go({ kind: next })}
              aria-label="Kind of result"
              sx={pill}
            >
              {ARTIFACT_KINDS.map(({ key, label }) => {
                const count = key ? counts[key] || 0 : allCount;
                return (
                  <ToggleButton key={key || "all"} value={key} aria-label={`${label} (${count})`}>
                    {keyword || smartResult ? `${label} (${count})` : label}
                  </ToggleButton>
                );
              })}
            </ToggleButtonGroup>
            <Autocomplete
              size="small"
              options={codes}
              getOptionLabel={(option) => (typeof option === "string" ? option : option.name)}
              isOptionEqualToValue={(option, value) =>
                (option.name || option).toLowerCase() === (value.name || value).toLowerCase()
              }
              value={current.code ? codes.find((c) => c.name.toLowerCase() === current.code.toLowerCase()) || { name: current.code, records: 0 } : null}
              onChange={(_e, value) => go({ code: value ? value.name || value : "" })}
              renderOption={(props, option) => (
                <li {...props} key={option.name}>
                  <Box sx={{ display: "flex", justifyContent: "space-between", width: "100%", gap: 2 }}>
                    <span>{option.name}</span>
                    <Typography variant="caption" color="text.secondary">
                      {`${option.records} record${option.records === 1 ? "" : "s"}`}
                    </Typography>
                  </Box>
                </li>
              )}
              renderInput={(params) => (
                <TextField {...params} label="Code or tool used" placeholder="Any" />
              )}
              sx={{ width: { xs: "100%", sm: 260 } }}
              noOptionsText="No codes recorded yet"
            />
          </Box>

          {/* STATUS LINE */}
          <Box sx={{ minHeight: 28, mb: 1 }}>
            {loading ? (
              <Typography variant="body2" color="text.secondary">
                Searching…
              </Typography>
            ) : keyword ? (
              <Typography variant="body2" sx={{ color: "#555" }} data-testid="artifact-summary">
                {hasQuery || current.code
                  ? `${total} result${total === 1 ? "" : "s"}${hasQuery ? ` for “${current.q}”` : ""}${
                      current.code ? ` in records that used ${current.code}` : ""
                    }`
                  : `Newest first, from ${indexed ? indexed.records : 0} public records (${
                      indexed ? indexed.artifacts : 0
                    } figures, scripts, datasets and tools)`}
              </Typography>
            ) : null}
            {smartOn && ranking ? (
              <Box sx={{ mt: 0.75 }} data-testid="smart-ranking">
                <Typography variant="caption" sx={{ color: MAROON, display: "flex", alignItems: "center", gap: 0.5 }}>
                  <AutoAwesome sx={{ fontSize: 14 }} aria-hidden /> Claude is ranking the results…
                </Typography>
                <LinearProgress
                  sx={{ mt: 0.5, height: 3, borderRadius: 2, bgcolor: "#F3E5E5", "& .MuiLinearProgress-bar": { bgcolor: MAROON } }}
                />
              </Box>
            ) : null}
            {smartShown && smartResult.terms && smartResult.terms.length ? (
              <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: "text.secondary" }}>
                {`Also searched for: ${smartResult.terms.slice(0, 8).join(", ")}`}
                {smartResult.models && smartResult.models.length
                  ? ` · ranked by ${modelLabel(smartResult.models[0])}`
                  : ""}
              </Typography>
            ) : null}
          </Box>

          {error ? (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          ) : null}
          {smartOn && smartError ? (
            <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setSmartError("")}>
              {smartError}
            </Alert>
          ) : null}

          {/* RESULTS */}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }} aria-live="polite">
            {loading ? (
              [0, 1, 2].map((i) => <ResultSkeleton key={i} />)
            ) : smartShown ? (
              <Fragment>
                {smartResult.results.map((result) => (
                  <ArtifactCard key={result.key} result={result} terms={terms} origin={origin} />
                ))}
                {(smartResult.others || []).length ? (
                  <Fragment>
                    <Typography variant="subtitle2" sx={{ mt: 2, color: "#555" }}>
                      Other keyword matches
                    </Typography>
                    {smartResult.others.map((result) => (
                      <ArtifactCard key={result.key} result={result} terms={terms} origin={origin} />
                    ))}
                  </Fragment>
                ) : null}
              </Fragment>
            ) : keywordResults.length ? (
              keywordResults.map((result) => (
                <ArtifactCard key={result.key} result={result} terms={terms} origin={origin} />
              ))
            ) : keyword && !error ? (
              <Paper
                variant="outlined"
                sx={{ p: 3, borderRadius: 2, textAlign: "center", bgcolor: "#FBFBFB" }}
                data-testid="artifact-empty"
              >
                <Typography sx={{ fontWeight: 600, color: "#333" }}>
                  {hasQuery ? `Nothing matches “${current.q}” yet` : "No public figures, scripts or data yet"}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
                  {hasQuery
                    ? `Try fewer or broader words${current.kind || current.code ? ", or clear the filters" : ""}${
                        smartAvailable && !smartOn ? ", or turn on Rank with Claude to search by meaning" : ""
                      }.`
                    : "Published records' figures, scripts, datasets and tools appear here."}
                </Typography>
              </Paper>
            ) : null}
          </Box>

          {!smartShown && keyword && keywordResults.length < total ? (
            <Box sx={{ display: "flex", justifyContent: "center", mt: 2.5 }}>
              <Button
                variant="outlined"
                onClick={showMore}
                disabled={moreLoading}
                sx={{ textTransform: "none", color: MAROON, borderColor: `${MAROON}66` }}
              >
                {moreLoading ? "Loading…" : `Show more (${total - keywordResults.length} left)`}
              </Button>
            </Box>
          ) : null}
        </Box>
      </Container>

      {/* CONSENT, once per session, before anything goes to Claude. */}
      <Dialog open={consentOpen} onClose={() => setConsentOpen(false)} maxWidth="sm">
        <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <AutoAwesome sx={{ color: MAROON }} /> Rank results with Claude?
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            Your question and the descriptions of the matching <b>public</b> records&rsquo; figures,
            scripts, datasets and tools are sent to Claude, which ranks them and says why each one fits.
            Nothing from private records or from the files themselves is sent. Each search uses 2 of
            your daily AI requests.
          </Typography>
          <Typography variant="body2" sx={{ mb: 1.5, color: "text.secondary" }}>
            {`${AI_WHERE} ${AI_PRIVACY}`}
          </Typography>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Do not put confidential information in your question.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConsentOpen(false)} sx={{ textTransform: "none", color: "#555" }}>
            Not now
          </Button>
          <Tooltip title="You will not be asked again in this browser session">
            <Button
              variant="contained"
              disableElevation
              onClick={() => {
                saveAiConsent(true);
                setConsented(true);
                setConsentOpen(false);
                go({ smart: true });
              }}
              sx={{ textTransform: "none", fontWeight: 700, bgcolor: MAROON, "&:hover": { bgcolor: "#5f0000" } }}
            >
              Turn on
            </Button>
          </Tooltip>
        </DialogActions>
      </Dialog>
    </Fragment>
  );
};

export default ArtifactsPage;
