import { createContext, useContext } from "solid-js";

export const RailPlace = createContext<"rail" | "rows">("rail");

export function useRailPlace() {
  return useContext(RailPlace);
}
