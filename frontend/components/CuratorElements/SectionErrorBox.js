import { useContext } from "react";
import { Alert, Box } from "@mui/material";

import PublishErrorsContext from "../../Context/PublishErrors/publishErrorsContext";

// One curator section's anchor. When the last publish failed because of
// something in this section, it is outlined in red with what to change.
const SectionErrorBox = ({ id, children }) => {
  const { errors, clearErrors } = useContext(PublishErrorsContext);
  const mine = (errors || []).filter((error) => error.sectionId === id);
  const failed = mine.length > 0;
  return (
    <Box
      id={id}
      data-publish-error={failed ? "true" : undefined}
      sx={{
        scrollMarginTop: 96,
        ...(failed
          ? { outline: "2px solid #d32f2f", outlineOffset: 4, borderRadius: 2, bgcolor: "rgba(211,47,47,0.03)" }
          : {}),
      }}
    >
      {failed ? (
        <Alert severity="error" onClose={clearErrors} sx={{ mt: 1 }} data-testid={`section-error-${id}`}>
          <strong>This section stopped the record from publishing.</strong>
          <ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>
            {mine.map((error, i) => (
              <li key={i}>{error.message}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {children}
    </Box>
  );
};

export default SectionErrorBox;
