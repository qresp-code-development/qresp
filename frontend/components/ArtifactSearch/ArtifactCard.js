import { useState } from "react";
import PropTypes from "prop-types";
import NextLink from "next/link";

import { Box, Chip, Link, Paper, Tooltip, Typography } from "@mui/material";
import {
  AutoAwesome,
  BuildOutlined,
  CodeOutlined,
  ArrowForward,
  InsertChartOutlined,
  StorageOutlined,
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

// The left column: the figure itself when it can be shown, else the kind's icon.
const Thumb = ({ result }) => {
  const [broken, setBroken] = useState(false);
  const look = KIND_LOOK[result.type] || KIND_LOOK.dataset;
  const Icon = ICONS[result.type] || StorageOutlined;
  const src = result.type === "figure" && !broken ? imageLink(result) : "";
  return (
    <Box
      sx={{
        width: { xs: 64, sm: 112 },
        height: { xs: 64, sm: 84 },
        flexShrink: 0,
        borderRadius: 1.5,
        border: "1px solid",
        borderColor: src ? "divider" : `${look.accent}33`,
        bgcolor: src ? "#fff" : look.fill,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={result.label}
          loading="lazy"
          onError={() => setBroken(true)}
          style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
        />
      ) : (
        <Icon sx={{ color: look.accent, fontSize: 32 }} aria-hidden />
      )}
    </Box>
  );
};

Thumb.propTypes = { result: PropTypes.object.isRequired };

const ArtifactCard = ({ result, terms, origin }) => {
  const [expanded, setExpanded] = useState(false);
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
      <Thumb result={result} />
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
                <Tooltip key={path} title={`Open ${path}`}>
                  <Link href={href} target="_blank" rel="noopener noreferrer" underline="hover" sx={sx}>
                    {label}
                  </Link>
                </Tooltip>
              ) : (
                <Tooltip key={path} title={path}>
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
    </Paper>
  );
};

ArtifactCard.propTypes = {
  result: PropTypes.object.isRequired,
  terms: PropTypes.array,
  origin: PropTypes.string,
};

export default ArtifactCard;
