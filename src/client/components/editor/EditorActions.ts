import { createContext } from "react";

export const EditorActions = createContext({
  noteId: "",
  focusMode: false,
  attach: () => {},
});
