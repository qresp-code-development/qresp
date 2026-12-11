// React Testing Library matchers (replaces the Enzyme adapter setup).
import "@testing-library/jest-dom";

// "Close every section after a load" is a module-level mode; a test that
// loads a draft must not leave the next test's sections closed.
import { resetSectionCollapse } from "./Utils/sectionCollapse";
afterEach(() => resetSectionCollapse());

// Explore remembers its filters, sort and page in sessionStorage for the Back
// button (Utils/viewState); one test's view must not open the next one's.
afterEach(() => {
  if (typeof window !== "undefined" && window.sessionStorage) window.sessionStorage.clear();
});
