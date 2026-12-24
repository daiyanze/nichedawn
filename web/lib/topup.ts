/** The slider that chooses how many credits to buy, on the plain pages (src/pricing.ts wrote the form): it says the number and the price as it moves. No imports: two scripts load it. */
export function startTopUp() {
  for (const form of document.querySelectorAll<HTMLFormElement>(".prtop form")) {
    const slider = form.querySelector<HTMLInputElement>("input[type=range]")!, price = form.querySelector("output b")!, count = form.querySelector("output span")!;
    const say = () => {
      const n = Number(slider.value);
      price.textContent = form.dataset.sign! + (n / Number(slider.step)) * Number(form.dataset.price);
      count.textContent = slider.dataset.unit!.replace("#", n.toLocaleString("en-US"));
      slider.setAttribute("aria-valuetext", `${count.textContent}, ${price.textContent}`);
    };
    slider.addEventListener("input", say);
    // a page that is opened again keeps where the slider was
    say();
  }
}
