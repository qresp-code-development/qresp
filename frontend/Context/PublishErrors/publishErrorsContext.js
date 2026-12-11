import { createContext, useCallback, useMemo, useState } from "react";

// The errors of the last failed publish, so each curator section can outline
// itself and say what to change (Utils/publishErrors, SectionErrorBox).
// Without a provider (other pages, tests) everything here is a no-op.
const PublishErrorsContext = createContext({
  errors: [],
  setErrors: () => {},
  clearErrors: () => {},
});

export const PublishErrorsState = ({ children }) => {
  const [errors, setErrorsState] = useState([]);
  const setErrors = useCallback((next) => setErrorsState(next || []), []);
  const clearErrors = useCallback(() => setErrorsState([]), []);
  const value = useMemo(() => ({ errors, setErrors, clearErrors }), [errors, setErrors, clearErrors]);
  return <PublishErrorsContext.Provider value={value}>{children}</PublishErrorsContext.Provider>;
};

export default PublishErrorsContext;
