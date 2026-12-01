/**
 * The layer `create` builds, only when there is text to draw. A deck.gl `TextLayer` with
 * `characterSet: 'auto'` builds its font atlas from the texts of its data; without data the
 * atlas canvas is empty and WebGL warns `texSubImage2D: no canvas` once per layer (an empty
 * map: no vessels, encounters or flagged states). Spread the result into the layer list.
 */
export function textLayerIfAny<L>(data: { readonly length: number }, create: () => L): L[] {
  return data.length > 0 ? [create()] : [];
}
