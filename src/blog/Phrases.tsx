import { loadDefaultJapaneseParser } from "budoux";
import { Fragment } from "react";

const parser = loadDefaultJapaneseParser();

/** Japanese text that wraps between phrases. Its element needs `word-break: keep-all`. */
export function Phrases({ children }: { children: string }) {
  return parser.parse(children).map((phrase, index) => <Fragment key={index}>{index > 0 && <wbr />}{phrase}</Fragment>);
}
