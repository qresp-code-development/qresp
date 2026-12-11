import PropTypes from "prop-types";
import { ToggleButton, ToggleButtonGroup, Typography, Box } from "@mui/material";

import {
  CODE_HOST,
  ELSEWHERE,
  FILE_SERVERS,
  fileServerOf,
} from "../Utils/fileServers";

export const ANY_FILE_SERVER = "any";

export const rowFileServer = (row) =>
  fileServerOf(row && row.paper && row.paper._Search__fileServerPath);

export const filterRowsByFileServer = (rows, where) =>
  where === ANY_FILE_SERVER ? rows : rows.filter((row) => rowFileServer(row) === where);

// Explore's "where are the files?" choice: Anywhere (default), each file
// server (RCC, NERSC) with its count, and -- only when some loaded record is
// there -- GitHub/GitLab and "Elsewhere" (another host, or no folder at all).
const FileServerFilter = ({ rows, value, onChange }) => {
  const counts = {};
  rows.forEach((row) => {
    const where = rowFileServer(row);
    counts[where] = (counts[where] || 0) + 1;
  });

  const options = [
    { key: ANY_FILE_SERVER, label: "Anywhere", count: rows.length },
    ...FILE_SERVERS.map(({ key, short }) => ({ key, label: short, count: counts[key] || 0 })),
    { key: CODE_HOST, label: "GitHub / GitLab", count: counts[CODE_HOST] || 0, optional: true },
    { key: ELSEWHERE, label: "Elsewhere", count: counts[ELSEWHERE] || 0, optional: true },
  ].filter((option) => !option.optional || option.count > 0 || option.key === value);

  return (
    <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 2 }}>
      <Typography variant="body2" sx={{ color: "#555" }} id="file-server-filter-label">
        Files on:
      </Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={value}
        // Clicking the selected option again would clear it; keep a choice.
        onChange={(_e, next) => next && onChange(next)}
        aria-labelledby="file-server-filter-label"
        sx={{ flexWrap: "wrap", gap: 0.75, "& .MuiToggleButtonGroup-grouped": { border: "1px solid #ccc !important", borderRadius: "16px !important", px: 1.5, py: 0.25, textTransform: "none" }, "& .Mui-selected": { backgroundColor: "#800000 !important", color: "#fff !important", borderColor: "#800000 !important" } }}
      >
        {options.map(({ key, label, count }) => (
          <ToggleButton key={key} value={key} aria-label={`Files on ${label} (${count})`}>
            {`${label} (${count})`}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
};

FileServerFilter.propTypes = {
  rows: PropTypes.array.isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
};

export default FileServerFilter;
