/**
 * js-framework-benchmark (github.com/krausest/js-framework-benchmark), the keyed table, written with lean.
 * README.md here says how to run it next to the frameworks that repository holds.
 */
import { signal, batch, selector, type Signal } from "../reactive";
import { For } from "../list";
const A = ["pretty","large","big","small","tall","short","long","handsome","plain","quaint","clean","elegant","easy","angry","crazy","helpful","mushy","odd","unsightly","adorable","important","inexpensive","cheap","expensive","fancy"];
const C = ["red","yellow","blue","green","pink","brown","purple","brown","white","black","orange"];
const N = ["table","chair","house","bbq","desk","car","pony","cookie","sandwich","burger","pizza","mouse","keyboard"];
const rnd = (n: number) => Math.round(Math.random() * 1000) % n;
interface Row { id: number; label: Signal<string> }
let nextId = 1;
const build = (n: number): Row[] => Array.from({ length: n }, () => ({ id: nextId++, label: signal(`${A[rnd(A.length)]} ${C[rnd(C.length)]} ${N[rnd(N.length)]}`) }));
const rows = signal<Row[]>([]), sel = signal<number | null>(null), isSel = selector(sel);
const Button = ({ id, text, fn }: { id: string; text: string; fn: () => void }) => (
  <div class="col-sm-6 smallpad"><button id={id} class="btn btn-primary btn-block" type="button" onClick={fn}>{text}</button></div>
);
const swap = () => { const d = rows.value.slice(); if (d.length > 998) { [d[1], d[998]] = [d[998], d[1]]; rows.value = d; } };
document.getElementById("main")!.append(
  <div class="container">
    <div class="jumbotron"><div class="row">
      <div class="col-md-6"><h1>lean</h1></div>
      <div class="col-md-6"><div class="row">
        <Button id="run" text="Create 1,000 rows" fn={() => (rows.value = build(1000))} />
        <Button id="runlots" text="Create 10,000 rows" fn={() => (rows.value = build(10000))} />
        <Button id="add" text="Append 1,000 rows" fn={() => (rows.value = [...rows.value, ...build(1000)])} />
        <Button id="update" text="Update every 10th row" fn={() => batch(() => { const d = rows.value; for (let i = 0; i < d.length; i += 10) d[i].label.value += " !!!"; })} />
        <Button id="clear" text="Clear" fn={() => (rows.value = [])} />
        <Button id="swaprows" text="Swap Rows" fn={swap} />
      </div></div>
    </div></div>
    <table class="table table-hover table-striped test-data"><tbody>
      <For each={rows} key={(r) => r.id}>{(row) => {
        const { id, label } = row.value;
        return (
          <tr class={() => (isSel(id) ? "danger" : "")}>
            <td class="col-md-1">{id}</td>
            <td class="col-md-4"><a onClick={() => (sel.value = id)}>{label}</a></td>
            <td class="col-md-1"><a onClick={() => (rows.value = rows.value.filter((x) => x.id !== id))}><span class="glyphicon glyphicon-remove" aria-hidden="true" /></a></td>
            <td class="col-md-6" />
          </tr>
        );
      }}</For>
    </tbody></table>
    <span class="preloadicon glyphicon glyphicon-remove" aria-hidden="true" />
  </div>);
