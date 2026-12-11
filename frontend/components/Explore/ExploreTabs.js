import PropTypes from "prop-types";
import NextLink from "next/link";

import { Box, Tab, Tabs } from "@mui/material";
import { CodeOutlined, LibraryBooksOutlined } from "@mui/icons-material";

// Explore searches two things: whole RECORDS (/search) and the figures,
// scripts, datasets and tools inside them (/artifacts). One switch at the top
// of both pages, so neither is a page a reader has to know exists.
export const EXPLORE_TABS = [
  { value: "records", label: "Records", href: "/explorer", Icon: LibraryBooksOutlined },
  { value: "artifacts", label: "Scripts, figures & data", href: "/artifacts", Icon: CodeOutlined },
];

const ExploreTabs = ({ current }) => (
  <Box sx={{ borderBottom: 1, borderColor: "divider", mb: 2.5 }}>
    <Tabs
      value={current}
      aria-label="What to search"
      textColor="inherit"
      sx={{
        minHeight: 42,
        "& .MuiTabs-indicator": { backgroundColor: "#800000", height: 3 },
        "& .MuiTab-root": {
          minHeight: 42,
          textTransform: "none",
          fontWeight: 600,
          fontSize: "0.95rem",
          color: "#555",
          px: 1.5,
        },
        "& .Mui-selected": { color: "#800000 !important" },
      }}
    >
      {EXPLORE_TABS.map(({ value, label, href, Icon }) => (
        <Tab
          key={value}
          value={value}
          label={label}
          icon={<Icon sx={{ fontSize: 18 }} />}
          iconPosition="start"
          component={NextLink}
          href={href}
          data-testid={`explore-tab-${value}`}
        />
      ))}
    </Tabs>
  </Box>
);

ExploreTabs.propTypes = { current: PropTypes.oneOf(["records", "artifacts"]).isRequired };

export default ExploreTabs;
