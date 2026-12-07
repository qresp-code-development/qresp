import { useState, createContext, useContext } from "react";
import PropTypes from "prop-types";

import { TextField, InputAdornment, IconButton, Box } from "@mui/material";
import { Search, Close } from "@mui/icons-material";

const TableSearchContext = createContext();

// The query lives in context so a record card can search for one of its
// tags. `query`/`setQuery` may be passed in so the table that renders this
// provider owns the value (it filters and remembers it); without them the
// provider keeps its own.
const TableSearchState = ({ children, query: controlledQuery, setQuery: controlledSetQuery }) => {
  const [ownQuery, setOwnQuery] = useState("");
  const controlled = typeof controlledSetQuery === "function";
  const query = controlled ? controlledQuery || "" : ownQuery;
  const setQuery = controlled ? controlledSetQuery : setOwnQuery;
  return (
    <TableSearchContext.Provider value={{ query, setQuery }}>
      {children}
    </TableSearchContext.Provider>
  );
};

/**
 * The rows matching a keyword query: every whitespace-separated term must
 * appear (any order, any searchable column, case-insensitive). Pure, so the
 * table derives its filtered list from the CURRENT rows on every render.
 *
 * It used to be held as state and set from a 350 ms timer that captured the
 * rows of the render that scheduled it -- on Explore that was the empty list
 * shown while records load. When the records arrived inside those 350 ms (a
 * Back navigation answers from the browser cache), the timer then replaced
 * them with the empty list: "Showing 0 of 72 Records Available".
 */
const filterRowsByQuery = (rows, columns, query) => {
  const terms = String(query || "").trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return rows;
  // Escape special regex chars so a literal "C++" doesn't break the pattern.
  const regexes = terms.map(
    (t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
  );
  return rows.filter((data) => {
    // Combine all searchable fields into one string for this row.
    let text = "";
    for (const col of columns) {
      if (!col.options.searchable) continue;
      const val = col.options.searchValue
        ? col.options.searchValue(data[col.name])
        : col.options.value(data[col.name]);
      text += " " + String(val ?? "");
    }
    return regexes.every((re) => re.test(text));
  });
};

// Only the input. Filtering is the table's (see filterRowsByQuery).
const TableSearch = () => {
  const { query, setQuery } = useContext(TableSearchContext);

  const onSubmit = (e) => {
    e.preventDefault();
  };

  const clearSearch = () => {
    setQuery("");
  };

  const onChange = (e) => {
    setQuery(e.target.value);
  };

  return (
    <Box sx={{ my: 1 }}>
      <form noValidate onSubmit={onSubmit}>
        <TextField
          value={query}
          name="query"
          type="text"
          // MUI 9 reads slotProps only; a separate inputProps is ignored.
          slotProps={{
            htmlInput: { "aria-label": "Search records by keyword" },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search color="primary" />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment
                  position="end"
                  sx={{ visibility: query.length > 0 ? "visible" : "hidden" }}
                >
                  <IconButton size="small" onClick={clearSearch} aria-label="Clear the keyword search">
                    <Close sx={{ color: "text.secondary", fontSize: 18 }} />
                  </IconButton>
                </InputAdornment>
              ),
            },
          }}
          placeholder="Search by keywords — title, author, tags…"
          onChange={onChange}
          size="small"
          variant="outlined"
          fullWidth
          sx={{
            "& .MuiOutlinedInput-root": { borderRadius: 2, bgcolor: "#fff", minHeight: 44 },
          }}
        />
      </form>
    </Box>
  );
};

TableSearchState.propTypes = {
  children: PropTypes.node,
  query: PropTypes.string,
  setQuery: PropTypes.func,
};

export { TableSearchContext, TableSearchState, filterRowsByQuery };
export default TableSearch;
