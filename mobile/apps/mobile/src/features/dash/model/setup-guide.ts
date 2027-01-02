/** Which steps to show for turning Dash Controls on. Samsung puts the switch somewhere else. */
export function isSamsung(manufacturer: string, brand: string): boolean {
  return manufacturer.toLowerCase() === "samsung" || brand.toLowerCase() === "samsung";
}
