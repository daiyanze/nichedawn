/** The reply a request for a correction or a removal gets, ready to be changed before it goes out. In the language the form was sent in. No DOM. */
import type { AdminRequest } from "../../src/me";

export type Outcome = "remove" | "correct" | "decline";

export function replyFor(r: Pick<AdminRequest, "name" | "lang">, act: Outcome): string {
  const n = `“${r.name}”`;
  if (r.lang === "zh") {
    return `你好，\n\n${act === "remove" ? `${n}已经从 Nichedawn 移除，以后的每日扫描也会跳过它。它的页面和搜索结果在一小时内消失，其他列表在下一次每日更新后消失。`
      : act === "correct" ? `${n}在 Nichedawn 上的条目已经更正，最晚一小时后能看到。`
      : `我们没能确认你是${n}的发布者，所以这次没有改动。请用商店页面上显示的联系邮箱再提交一次。`}\n\nNichedawn`;
  }
  return `Hello,\n\n${act === "remove" ? `${n} has been taken off Nichedawn, and the daily scan leaves it out from now on. Its page and search results are gone within the hour, the other lists after the next daily update.`
    : act === "correct" ? `The entry of ${n} on Nichedawn has been corrected. You will see it within the hour.`
    : `We could not tell that you publish ${n}, so nothing was changed. Please send the form again with the contact address shown on its store page.`}\n\nNichedawn`;
}
