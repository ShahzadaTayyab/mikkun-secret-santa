import { createContext } from "react";

/** False when the user prefers reduced motion: SMIL elements are left out and Mikkun holds a still pose. */
export const MotionContext = createContext(true);
