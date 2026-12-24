import { createContext, useContext } from "solid-js";

export const RailPlace = createContext<"rail" | "rows" | "foot">("rail");

export function useRailPlace() {
  return useContext(RailPlace);
}
