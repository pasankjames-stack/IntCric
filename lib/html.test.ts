import { expect, test } from "vitest";
import { decodeText } from "./html";

test("decodes named and numeric entities, tidies spaces, leaves unknown ones", () => {
  expect(decodeText("won by an inns &amp; 25 runs")).toBe("won by an inns & 25 runs");
  expect(decodeText(" c &dagger;Carey&nbsp;b Starc ")).toBe("c †Carey b Starc");
  expect(decodeText("Queen&#39;s Park &#x26; &quot;Oval&quot;")).toBe('Queen\'s Park & "Oval"');
  expect(decodeText("Tom &madeup; Jones")).toBe("Tom &madeup; Jones");
  expect(decodeText("&amp;amp;")).toBe("&amp;");
});
