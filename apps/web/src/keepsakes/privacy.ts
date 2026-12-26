// Free-form wishes and names can themselves contain pasted invite links.
// Filter before selection so a partial excerpt cannot reveal the token.
export function printable(value: string) {
  return value
    .replace(
      /\S*(?:[#?&](?:access_token|refresh_token|token|code)=|\/exchange\/join\/|\/visit\/)\S+/giu,
      "[private link]",
    )
    .replace(
      /\b(?:tok_(?:tree|exchange)_\S+|Bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.[\w-]+)/giu,
      "[private]",
    );
}
