import { afterEach, describe, expect, it } from "vitest";
import { startDomTranslation, type DomTranslation } from "./domTranslator";
import { createTranslator } from "./translate";

const translator = createTranslator({
  "حفظ": "Save",
  "الإعدادات": "Settings",
  "ابحث…": "Search…",
  "أغلق": "Close",
  "شمس": null,
  "أنجزت {0} من {1}": "Done {0} of {1}",
  "من": "from",
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let running: DomTranslation | undefined;
let host: HTMLElement;

function mount(html: string) {
  host = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  running = startDomTranslation(host, translator);
}

afterEach(() => {
  running?.stop();
  running = undefined;
  host?.remove();
});

describe("startDomTranslation", () => {
  it("translates text and attributes already on the page", () => {
    mount(`<button title="أغلق">حفظ</button><input placeholder="ابحث…" />`);
    expect(host.querySelector("button")!.textContent).toBe("Save");
    expect(host.querySelector("button")!.getAttribute("title")).toBe("Close");
    expect(host.querySelector("input")!.getAttribute("placeholder")).toBe("Search…");
  });

  it("translates a textarea's placeholder and never what is typed in it", () => {
    mount(`<div><textarea placeholder="ابحث…">حفظ</textarea><textarea data-no-translate placeholder="ابحث…"></textarea></div>`);
    const [box, optedOut] = host.querySelectorAll("textarea");
    expect(box.placeholder).toBe("Search…");
    expect(box.value).toBe("حفظ");
    expect(optedOut.placeholder).toBe("ابحث…");
  });

  it("translates what is added or changed later", async () => {
    mount(`<p>حفظ</p>`);
    const p = document.createElement("p");
    p.textContent = "الإعدادات";
    host.appendChild(p);
    await flush();
    expect(p.textContent).toBe("Settings");

    // React writing a new value into a text node it owns.
    (host.firstElementChild!.firstChild as Text).nodeValue = "الإعدادات";
    await flush();
    expect(host.firstElementChild!.textContent).toBe("Settings");
  });

  it("leaves opted-out and unknown Arabic alone", () => {
    mount(`<p data-no-translate>حفظ</p><p>شمس</p><p>كلام آخر</p>`);
    expect([...host.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["حفظ", "شمس", "كلام آخر"]);
  });

  it("flips an English run out of an RTL island and back", () => {
    mount(`<div dir="rtl"><span>حفظ</span></div>`);
    expect(host.querySelector("span")!.getAttribute("dir")).toBe("ltr");
    running!.stop();
    running = undefined;
    expect(host.querySelector("span")!.hasAttribute("dir")).toBe(false);
  });

  it("remembers the Arabic for hybrid mode and restores it on stop", () => {
    mount(`<button aria-label="أغلق"></button><p>حفظ <b>الإعدادات</b></p>`);
    const p = host.querySelector("p")!;
    expect(p.textContent).toBe("Save Settings");
    expect(running!.isTranslated(p)).toBe(true);
    expect(running!.originalText(p)).toBe("حفظ الإعدادات");
    expect(running!.originalText(host.querySelector("button")!)).toBe("أغلق");

    running!.stop();
    running = undefined;
    expect(p.textContent).toBe("حفظ الإعدادات");
    expect(host.querySelector("button")!.getAttribute("aria-label")).toBe("أغلق");
  });

  it("translates JSX text runs split around values as one sentence", async () => {
    mount(`<p></p>`);
    const p = host.querySelector("p")!;
    // What React renders for <p>أنجزت {done} من {total}</p>
    const runs = ["أنجزت ", "3", " من ", "5"].map((v) => document.createTextNode(v));
    runs.forEach((r) => p.appendChild(r));
    await flush();
    expect(p.textContent).toBe("Done 3 of 5");
    expect(running!.originalText(p)).toBe("أنجزت 3 من 5");

    // React updates one value in place.
    runs[1].nodeValue = "4";
    await flush();
    expect(p.textContent).toBe("Done 4 of 5");

    running!.stop();
    running = undefined;
    expect(p.textContent).toBe("أنجزت 4 من 5");
  });
});
