import PropTypes from "prop-types";

import Drawer from "../drawer";
import LabelValue from "../labelvalue";

import { Box } from "@mui/material";

import { repoFilesOf, shortCommit } from "../../Utils/repoLookup";

const FileServerInfo = ({ fileserverpath, defaultOpen, editor, children }) => {
  const repo = repoFilesOf(fileserverpath);
  return (
    <Drawer
      heading="File Server Information"
      defaultOpen={defaultOpen}
      editor={editor}
    >
      <Box sx={{ my: 1 }}>
        {/* Files kept in a GitHub/GitLab repository are pinned to one
            commit; the repository page at that commit is the useful link. */}
        {repo ? (
          <LabelValue
            label={`${repo.hostLabel} repository`}
            value={`${repo.path}${repo.folder ? `/${repo.folder}` : ""} @ ${shortCommit(repo.commit)}`}
            link={repo.treeUrl}
          />
        ) : (
          <LabelValue
            label="File Server Path"
            value={fileserverpath}
            link={fileserverpath}
          />
        )}
      </Box>
      {/* Curator-only actions on the saved path (e.g. folder analysis). The
          public paper page passes none. */}
      {children}
    </Drawer>
  );
};

FileServerInfo.propTypes = {
  fileserverpath: PropTypes.string.isRequired,
  editor: PropTypes.func,
  defaultOpen: PropTypes.bool,
  children: PropTypes.node,
};

export default FileServerInfo;
