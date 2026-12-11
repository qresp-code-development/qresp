import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import NextLink from "next/link";

import {
  Box,
  ButtonBase,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Link,
  Paper,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  ArrowForward,
  AutoAwesome,
  BuildOutlined,
  Close,
  CodeOutlined,
  InsertChartOutlined,
  PictureAsPdf,
  StorageOutlined,
  ZoomIn,
} from "@mui/icons-material";

import {
  KIND_LOOK,
  RELEVANCE_LABEL,
  basename,
  fileLink,
  imageLink,
  matchedText,
  recordHref,
  splitHighlights,
} from "../../Utils/artifactSearch";
import { isMixedContent, isPdfFile } from "../../Utils/fileServerUrl";

const ICONS = {
  figure: InsertChartOutlined,
  script: CodeOutlined,
  dataset: StorageOutlined,
  tool: BuildOutlined,
};

const Highlighted = ({ text, terms }) => (
  <>
    {splitHighlights(text, terms).map((piece, i) =>
      piece.hit ? (
        <Box
          key={i}
          component="mark"
          sx={{ bgcolor: "#FFF1C2", color: "inherit", px: 0.25, borderRadius: 0.5 }}
        >
          {piece.text}
        </Box>
      ) : (
        <span key={i}>{piece.text}</span>
      )
    )}
  </>
);

Highlighted.propTypes = { text: PropTypes.string, terms: PropTypes.array };

export const KindChip = ({ kind, size = "small" }) => {
  const look = KIND_LOOK[kind] || KIND_LOOK.dataset;
  return (
    <Chip
      size={size}
      label={look.name}
      sx={{
        height: 22,
        fontWeight: 700,
        fontSize: "0.7rem",
        letterSpacing: "0.02em",
        bgcolor: look.fill,
        color: look.accent,
        border: `1px solid ${look.accent}33`,
      }}
    />
  );
};

KindChip.propTypes = { kind: PropTypes.string, size: PropTypes.string };

// True once the element has come near the viewport (and stays true), so a
// page of PDF figures does not start twenty PDF viewers at once.
const useNearViewport = () => {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || near) return undefined;
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      setNear(true);
      return undefined;
    }
    const observer = new window.IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [near]);
  return [ref, near];
};

// A figure as the record page shows it: an image as <img>, a PDF in the
// browser's own PDF viewer (no toolbar). `size` "thumb" or "large".
export const FigurePreview = ({ result, size = "thumb" }) => {
  const [broken, setBroken] = useState(false);
  const [ref, near] = useNearViewport();
  const url = imageLink(result);
  const pdf = isPdfFile(result.image);
  const blocked = url && isMixedContent(url);
  const large = size === "large";
  const look = KIND_LOOK.figure;

  if (!url || broken || blocked) {
    return (
      <Box
        ref={ref}
        sx={{ height: "100%", width: "100%", display: "flex", flexDirection: "column",
              alignItems: "center", justifyContent: "center", gap: 0.5, bgcolor: look.fill }}
        data-testid="figure-preview-missing"
      >
        <InsertChartOutlined sx={{ color: look.accent, fontSize: large ? 56 : 32 }} aria-hidden />
        {large ? (
          <Typography variant="body2" color="text.secondary">
            {blocked
              ? "This page is HTTPS and the file server is HTTP, so the browser blocks the figure."
              : "The figure could not be loaded from the file server."}
          </Typography>
        ) : null}
      </Box>
    );
  }

  if (pdf) {
    return (
      <Box ref={ref} sx={{ height: "100%", width: "100%", bgcolor: "#fff" }}>
        {near ? (
          <Box
            component="object"
            data={`${url}#toolbar=0&navpanes=0&scrollbar=0&view=Fit`}
            type="application/pdf"
            aria-label={result.label}
            data-testid="figure-preview-pdf"
            sx={{ display: "block", width: "100%", height: "100%", border: 0,
                  // The thumbnail is a picture to click, not a viewer to scroll.
                  pointerEvents: large ? "auto" : "none" }}
          >
            {/* Shown only where the browser has no inline PDF viewer. */}
            <Box sx={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center",
                       justifyContent: "center", gap: 0.5, bgcolor: look.fill }}>
              <PictureAsPdf sx={{ color: "#800000", fontSize: large ? 56 : 30 }} aria-hidden />
              <Typography variant="caption" color="text.secondary">PDF figure</Typography>
            </Box>
          </Box>
        ) : null}
      </Box>
    );
  }

  return (
    <Box ref={ref} sx={{ height: "100%", width: "100%", display: "flex", alignItems: "center",
                         justifyContent: "center", bgcolor: "#fff" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={result.text || result.label}
        loading="lazy"
        onError={() => setBroken(true)}
        data-testid="figure-preview-image"
        style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
      />
    </Box>
  );
};

FigurePreview.propTypes = { result: PropTypes.object.isRequired, size: PropTypes.string };

// The left column: the figure itself (click for a large view), else the
// kind's icon.
const Thumb = ({ result, onOpen }) => {
  const look = KIND_LOOK[result.type] || KIND_LOOK.dataset;
  const Icon = ICONS[result.type] || StorageOutlined;
  const figure = result.type === "figure" && result.image;
  const box = {
    width: figure ? { xs: 96, sm: 176 } : { xs: 56, sm: 72 },
    height: figure ? { xs: 80, sm: 132 } : { xs: 56, sm: 72 },
    flexShrink: 0,
    borderRadius: 1.5,
    border: "1px solid",
    borderColor: figure ? "divider" : `${look.accent}33`,
    bgcolor: figure ? "#fff" : look.fill,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    position: "relative",
    p: 0,
  };
  if (!figure) {
    return (
      <Box sx={box}>
        <Icon sx={{ color: look.accent, fontSize: 30 }} aria-hidden />
      </Box>
    );
  }
  return (
    <ButtonBase
      onClick={onOpen}
      aria-label={`View ${result.label} larger`}
      data-testid="figure-thumb"
      sx={{
        ...box,
        "&:hover .zoom-hint, &:focus-visible .zoom-hint": { opacity: 1 },
        "&:focus-visible": { outline: "2px solid #800000", outlineOffset: 2 },
      }}
    >
      <FigurePreview result={result} />
      <Box
        className="zoom-hint"
        aria-hidden
        sx={{ position: "absolute", right: 4, bottom: 4, opacity: 0, transition: "opacity 120ms",
              bgcolor: "rgba(255,255,255,0.92)", borderRadius: 1, px: 0.5, display: "flex",
              alignItems: "center", gap: 0.25, fontSize: "0.7rem", color: "#333",
              boxShadow: "0 1px 3px rgba(0,0,0,0.15)" }}
      >
        <ZoomIn sx={{ fontSize: 14 }} /> View
      </Box>
    </ButtonBase>
  );
};

Thumb.propTypes = { result: PropTypes.object.isRequired, onOpen: PropTypes.func };

const ArtifactCard = ({ result, terms, origin }) => {
  const [expanded, setExpanded] = useState(false);
  const [viewing, setViewing] = useState(false);
  const record = result.record || {};
  const text = result.text || "";
  const long = text.length > 260;
  const shown = long && !expanded ? `${text.slice(0, 250).trimEnd()}…` : text;
  const files = result.files || [];
  const more = Math.max(0, (result.file_count || files.length) - files.length);

  return (
    <Paper
      component="article"
      variant="outlined"
      data-testid="artifact-result"
      sx={{
        p: { xs: 1.5, sm: 2 },
        display: "flex",
        gap: 2,
        borderRadius: 2,
        transition: "border-color 120ms, box-shadow 120ms",
        "&:hover": { borderColor: "#80000055", boxShadow: "0 2px 10px rgba(0,0,0,0.05)" },
      }}
    >
      <Thumb result={result} onOpen={() => setViewing(true)} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <KindChip kind={result.type} />
          <Typography
            component="h3"
            sx={{ fontWeight: 700, fontSize: "1.02rem", color: "#222", wordBreak: "break-word" }}
          >
            <Highlighted text={result.label} terms={terms} />
          </Typography>
          {result.relevance ? (
            <Chip
              size="small"
              icon={<AutoAwesome sx={{ fontSize: 14 }} />}
              label={RELEVANCE_LABEL[result.relevance] || "Related"}
              sx={{
                height: 22,
                fontSize: "0.7rem",
                fontWeight: 600,
                bgcolor: result.relevance === 3 ? "#800000" : "#F3E5E5",
                color: result.relevance === 3 ? "#fff" : "#800000",
                "& .MuiChip-icon": { color: "inherit" },
              }}
            />
          ) : null}
        </Box>

        {text ? (
          <Typography variant="body2" sx={{ color: "#444", mt: 0.75, lineHeight: 1.55 }}>
            <Highlighted text={shown} terms={terms} />
            {long ? (
              <Link
                component="button"
                variant="body2"
                onClick={() => setExpanded((v) => !v)}
                sx={{ ml: 0.5, verticalAlign: "baseline" }}
              >
                {expanded ? "less" : "more"}
              </Link>
            ) : null}
          </Typography>
        ) : null}

        {result.why ? (
          <Typography
            variant="body2"
            sx={{ mt: 0.75, color: "#5D1A1A", display: "flex", gap: 0.75, alignItems: "flex-start" }}
            data-testid="artifact-why"
          >
            <AutoAwesome sx={{ fontSize: 16, mt: "2px", color: "#800000" }} aria-hidden />
            <span>
              <Box component="span" sx={{ fontWeight: 600 }}>
                Why it fits:{" "}
              </Box>
              {result.why}
            </span>
          </Typography>
        ) : matchedText(result.matched) ? (
          <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: "text.secondary" }}>
            {matchedText(result.matched)}
          </Typography>
        ) : null}

        {files.length ? (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mt: 1 }}>
            {files.slice(0, 4).map((path) => {
              const href = fileLink(result, path);
              const label = basename(path) || path;
              const sx = {
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                fontSize: "0.75rem",
                px: 0.75,
                py: 0.25,
                borderRadius: 1,
                bgcolor: "#F5F6F7",
                border: "1px solid #E3E6E8",
                color: "#37474F",
                maxWidth: 280,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              };
              return href ? (
                <Tooltip describeChild key={path} title={`Open ${path}`}>
                  <Link href={href} target="_blank" rel="noopener noreferrer" underline="hover" sx={sx}>
                    {label}
                  </Link>
                </Tooltip>
              ) : (
                <Tooltip describeChild key={path} title={path}>
                  <Box component="span" sx={sx}>
                    {label}
                  </Box>
                </Tooltip>
              );
            })}
            {more + Math.max(0, files.length - 4) > 0 ? (
              <Typography variant="caption" sx={{ color: "text.secondary", alignSelf: "center" }}>
                {`+${more + Math.max(0, files.length - 4)} more`}
              </Typography>
            ) : null}
          </Box>
        ) : null}

        {(result.linked || []).length ? (
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.75, mt: 1 }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Linked:
            </Typography>
            {result.linked.slice(0, 4).map((link) => {
              const look = KIND_LOOK[link.type] || KIND_LOOK.dataset;
              return (
                <Box
                  key={link.id}
                  component="span"
                  sx={{
                    fontSize: "0.75rem",
                    px: 0.75,
                    borderRadius: 1,
                    borderLeft: `3px solid ${look.accent}`,
                    bgcolor: look.fill,
                    color: "#333",
                    maxWidth: 240,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                  title={`${look.name}: ${link.label}`}
                >
                  {link.label}
                </Box>
              );
            })}
          </Box>
        ) : null}

        <Box
          sx={{
            mt: 1.25,
            pt: 1,
            borderTop: "1px dashed #E3E6E8",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="caption" sx={{ color: "#555", minWidth: 0, flex: 1 }}>
            <Box component="span" sx={{ color: "text.secondary" }}>
              From{" "}
            </Box>
            <Box component="span" sx={{ fontWeight: 600, color: "#333" }}>
              {record.title || "Untitled record"}
            </Box>
            {[record.authors, record.year].filter(Boolean).length
              ? ` · ${[record.authors, record.year].filter(Boolean).join(", ")}`
              : ""}
            {(result.codes || []).length && result.type !== "tool"
              ? ` · ${result.codes.slice(0, 3).join(", ")}`
              : ""}
          </Typography>
          <Link
            component={NextLink}
            href={recordHref(result, origin)}
            underline="none"
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.5,
              fontWeight: 700,
              fontSize: "0.85rem",
              color: "#800000",
              "&:hover": { textDecoration: "underline" },
            }}
            data-testid="artifact-open-record"
          >
            Open record
            <ArrowForward sx={{ fontSize: 15 }} aria-hidden />
          </Link>
        </Box>
      </Box>
      {viewing ? (
        <Dialog open onClose={() => setViewing(false)} maxWidth="lg" fullWidth aria-labelledby={`view-${result.key}`}>
          <DialogTitle id={`view-${result.key}`} sx={{ pr: 6, fontWeight: 700 }}>
            {result.label}
            <Typography component="span" variant="body2" sx={{ display: "block", color: "text.secondary", fontWeight: 400 }}>
              {record.title}
            </Typography>
            <IconButton aria-label="Close" onClick={() => setViewing(false)} sx={{ position: "absolute", right: 8, top: 8 }}>
              <Close />
            </IconButton>
          </DialogTitle>
          <DialogContent dividers>
            <Box sx={{ height: { xs: "55vh", md: "68vh" }, border: "1px solid", borderColor: "divider", borderRadius: 1, overflow: "hidden" }}>
              <FigurePreview result={result} size="large" />
            </Box>
            {result.text ? (
              <Typography variant="body2" sx={{ mt: 1.5, color: "#444" }}>
                {result.text}
              </Typography>
            ) : null}
            <Box sx={{ display: "flex", gap: 2, mt: 1.5, flexWrap: "wrap" }}>
              {imageLink(result) ? (
                <Link href={imageLink(result)} target="_blank" rel="noopener noreferrer" sx={{ color: "#800000", fontWeight: 600 }}>
                  Open file
                </Link>
              ) : null}
              <Link component={NextLink} href={recordHref(result, origin)} sx={{ color: "#800000", fontWeight: 600 }}>
                Open record
              </Link>
            </Box>
          </DialogContent>
        </Dialog>
      ) : null}
    </Paper>
  );
};

ArtifactCard.propTypes = {
  result: PropTypes.object.isRequired,
  terms: PropTypes.array,
  origin: PropTypes.string,
};

export default ArtifactCard;
